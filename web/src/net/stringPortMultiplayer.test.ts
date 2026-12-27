// @vitest-environment node
//
// Optional integration test using the real Java server over StringConnection.
// Build Java classes/resources first, then set JS_JAVA_STRING_TEST=1.
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  decode,
  MessageType,
  SOCJoinGame,
  SOCLeaveGame,
  SOCSitDown,
  type SOCMessage,
} from '../protocol';
import {
  connectStore, createGame, disconnectStore, joinGame, leaveGame, sitDown, startGame, useGameStore,
  putPiece, uploadCustomMap,
} from '../store/gameStore';
import { getAdjacentEdgesToNode, getAdjacentNodesToEdge } from '../board/coords';
import { PIECE_ROAD, PIECE_SETTLEMENT } from '../board/types';
import { generateIsland } from '../map-editor/editorEnhancements';
import { edgesAroundHex } from '../map-editor/editorGrid';
import { parseCoord, serializeMapJson } from '../map-editor/mapSchema';
import { GameConnection } from './GameConnection';

const enabled = process.env.JS_JAVA_STRING_TEST === '1';
const originalWebSocket = globalThis.WebSocket;

describe.skipIf(!enabled)('multiplayer with the Java StringConnection server', () => {
  let bridge: ChildProcessWithoutNullStreams;
  let classes: string;
  let nextId = 0;
  const sockets = new Map<string, BridgeSocket>();

  class BridgeSocket {
    readonly id = String(++nextId);
    readyState = 0;
    readonly frames: SOCMessage[] = [];
    onopen: ((ev: unknown) => void) | null = null;
    onclose: ((ev: unknown) => void) | null = null;
    onerror: ((ev: unknown) => void) | null = null;
    onmessage: ((ev: { data: unknown }) => void) | null = null;

    constructor() {
      sockets.set(this.id, this);
      bridge.stdin.write('OPEN ' + this.id + '\n');
    }

    send(data: string): void {
      bridge.stdin.write('SEND ' + this.id + ' ' + Buffer.from(data).toString('base64') + '\n');
    }

    close(): void {
      sockets.delete(this.id);
      this.readyState = 3;
      bridge.stdin.write('CLOSE ' + this.id + '\n');
      this.onclose?.({});
    }
  }

  beforeAll(() => {
    classes = mkdtempSync(resolve(tmpdir(), 'jsettlers-string-'));
    const root = resolve(process.cwd(), '..');
    const javaBin = process.env.JAVA_BIN ?? '/opt/homebrew/opt/openjdk@17/bin/java';
    const javacBin = process.env.JAVAC_BIN ?? '/opt/homebrew/opt/openjdk@17/bin/javac';
    const cp = [
      resolve(root, 'build/classes/java/main'),
      resolve(root, 'build/resources/main'),
      resolve(root, 'build/runtime-libs/*'),
      classes,
    ].join(delimiter);
    const compile = spawnSync(javacBin, [
      '-cp', cp, '-d', classes, resolve(root, 'web/scripts/StringPortBridge.java'),
    ], { encoding: 'utf8' });
    if (compile.status !== 0) throw new Error(compile.stderr || String(compile.error));
    bridge = spawn(javaBin, ['-cp', cp, 'StringPortBridge']);
    let errors = '';
    bridge.stderr.on('data', (data: Buffer) => { errors += data.toString(); });
    bridge.on('exit', (code) => {
      if (code !== 0 && code !== null) console.error('StringPortBridge failed', code, errors);
    });
    createInterface({ input: bridge.stdout }).on('line', (line) => {
      const [kind, id, data] = line.split(' ');
      const socket = sockets.get(id);
      if (!socket) return;
      if (kind === 'OPENED') {
        socket.readyState = 1;
        socket.onopen?.({});
      } else if (kind === 'FRAME') {
        const raw = Buffer.from(data, 'base64').toString('utf8');
        const message = decode(raw);
        if (message !== null) socket.frames.push(message);
        socket.onmessage?.({ data: raw });
      } else if (kind === 'CLOSED') {
        socket.readyState = 3;
        socket.onclose?.({});
      }
    });
    (globalThis as unknown as { WebSocket: unknown }).WebSocket = BridgeSocket;
  }, 30_000);

  afterEach(() => {
    disconnectStore();
    for (const socket of sockets.values()) socket.close();
    sockets.clear();
    (globalThis as unknown as { WebSocket: unknown }).WebSocket = BridgeSocket;
  });

  afterAll(() => {
    (globalThis as unknown as { WebSocket: unknown }).WebSocket = originalWebSocket;
    if (bridge) bridge.stdin.end('QUIT\n');
    if (classes) rmSync(classes, { recursive: true, force: true });
  });

  it('joins, seats, leaves and rejoins with the authenticated identity', async () => {
    const game = 'stringMulti';
    const received: SOCMessage[] = [];
    const host = connectStore();
    const hostSocket = sockets.get(String(nextId))!;
    const peer = new GameConnection();
    peer.onMessage((message) => received.push(message));
    peer.connect();
    const wait = async (check: () => void): Promise<void> => {
      await vi.waitFor(check, { timeout: 15_000, interval: 30 });
    };
    try {
      await wait(() => {
        expect(host.getServerVersion()).not.toBeNull();
        expect(peer.getServerVersion()).not.toBeNull();
      });
      createGame(game, 'HostHuman', []);
      await wait(() => expect(hostSocket.frames.some((m) => m.type === MessageType.GAMEMEMBERS)).toBe(true));
      expect(hostSocket.frames.findIndex((m) => m.type === MessageType.JOINGAMEAUTH))
        .toBeLessThan(hostSocket.frames.findIndex((m) => m.type === MessageType.GAMEMEMBERS));
      sitDown(0);
      await wait(() => expect(useGameStore.getState().currentGame?.mySeat).toBe(0));
      peer.send(new SOCJoinGame('GuestHuman', null, '-', game));
      await wait(() => expect(received.some((m) => m.type === MessageType.GAMEMEMBERS)).toBe(true));
      peer.send(new SOCSitDown(game, 'GuestHuman', 1, false));
      await wait(() => expect(useGameStore.getState().currentGame?.players[1]?.name).toBe('GuestHuman'));
      peer.send(new SOCLeaveGame('GuestHuman', '-', game));
      await wait(() => expect(useGameStore.getState().currentGame?.players[1]).toBeNull());
      const beforeRejoin = received.length;
      peer.send(new SOCJoinGame('GuestHuman', null, '-', game));
      await wait(() => expect(received.slice(beforeRejoin).some((m) =>
        m.type === MessageType.GAMEMEMBERS)).toBe(true));
      peer.send(new SOCSitDown(game, 'GuestHuman', 2, false));
      await wait(() => expect(useGameStore.getState().currentGame?.players[2]?.name).toBe('GuestHuman'));

      leaveGame();
      expect(useGameStore.getState().currentGame).toBeNull();
      joinGame(game, 'IgnoredNewName');
      await wait(() => expect(useGameStore.getState().currentGame?.gameName).toBe(game));
      sitDown(0);
      await wait(() => expect(useGameStore.getState().currentGame?.mySeat).toBe(0));
      expect(useGameStore.getState().nickname).toBe('HostHuman');
      expect(useGameStore.getState().currentGame?.players[0]?.name).toBe('HostHuman');

      startGame();
      await wait(() => {
        const gameState = useGameStore.getState().currentGame;
        expect(gameState?.gameState).toBeGreaterThanOrEqual(5);
        expect(gameState?.players.filter((p) => p?.isRobot)).toHaveLength(2);
      });
      peer.send(new SOCLeaveGame('GuestHuman', '-', game));
      await wait(() => expect(useGameStore.getState().currentGame?.players[2]?.isRobot).toBe(true));
      expect(useGameStore.getState().currentGame?.mySeat).toBe(0);
      const leaveIndex = hostSocket.frames.findLastIndex((m) =>
        m.type === MessageType.LEAVEGAME && (m as SOCLeaveGame).nickname === 'GuestHuman');
      const replacementIndex = hostSocket.frames.findLastIndex((m) =>
        m.type === MessageType.SITDOWN && (m as SOCSitDown).playerNumber === 2 &&
        (m as SOCSitDown).robotFlag);
      expect(leaveIndex).toBeGreaterThanOrEqual(0);
      expect(replacementIndex).toBeGreaterThan(leaveIndex);
    } finally {
      peer.close();
    }
  }, 90_000);

  it('uploads a generated six-player island and plays its initial placement', async () => {
    const host = connectStore();
    const wait = async (check: () => void): Promise<void> => {
      await vi.waitFor(check, { timeout: 20_000, interval: 30 });
    };
    await wait(() => expect(host.getServerVersion()).not.toBeNull());
    const map = generateIsland(42, 'large');
    expect(uploadCustomMap('sixp.map.json', serializeMapJson(map))).toBe(true);
    await wait(() => expect(useGameStore.getState().notice).toContain('SC_XSIXP'));
    createGame('sixIsland', 'IslandHost', [
      { key: 'PL', optType: 'int', desc: 'Players', curIntValue: 6 },
    ], 'SC_XSIXP');
    await wait(() => expect(useGameStore.getState().currentGame?.gameName).toBe('sixIsland'));
    sitDown(0);
    await wait(() => expect(useGameStore.getState().currentGame?.mySeat).toBe(0));
    startGame();
    await wait(() => {
      const game = useGameStore.getState().currentGame;
      expect(game?.gameState).toBeGreaterThanOrEqual(5);
      expect(game?.players.filter((p) => p?.isRobot)).toHaveLength(5);
      expect(game?.board).not.toBeNull();
    });
    const expectedCoords = new Set(map.landHexes.map((hex) => parseCoord(hex.coord)!));
    const board = useGameStore.getState().currentGame!.board!;
    const actualCoords = new Set(board.hexes.map((hex) => hex.coord));
    for (const coord of expectedCoords) expect(actualCoords.has(coord)).toBe(true);
    expect(board.ports.length).toBeGreaterThanOrEqual(4);
    await wait(() => {
      const game = useGameStore.getState().currentGame;
      expect(game?.currentPlayerNumber).toBe(0);
      expect(game?.gameState).toBe(5);
      expect(game?.potentialNodes.length).toBeGreaterThan(0);
    });
    const game = useGameStore.getState().currentGame!;
    const blocked = new Set<number>();
    for (const piece of game.pieces) {
      if (piece.ptype !== PIECE_SETTLEMENT) continue;
      blocked.add(piece.coord);
      for (const edge of getAdjacentEdgesToNode(piece.coord)) {
        for (const neighbor of getAdjacentNodesToEdge(edge)) blocked.add(neighbor);
      }
    }
    const node = game.potentialNodes.find((coord) => !blocked.has(coord));
    expect(node).toBeDefined();
    putPiece(PIECE_SETTLEMENT, node!);
    await wait(() => expect(useGameStore.getState().currentGame?.pieces.some(
      (p) => p.playerNumber === 0 && p.ptype === PIECE_SETTLEMENT && p.coord === node,
    )).toBe(true));
    const landEdges = new Set([...expectedCoords].flatMap(edgesAroundHex));
    const road = getAdjacentEdgesToNode(node!).find((edge) => landEdges.has(edge));
    expect(road).toBeDefined();
    putPiece(PIECE_ROAD, road!);
    await wait(() => expect(useGameStore.getState().currentGame?.pieces.some(
      (p) => p.playerNumber === 0 && p.ptype === PIECE_ROAD && p.coord === road,
    )).toBe(true));
  }, 90_000);
});
