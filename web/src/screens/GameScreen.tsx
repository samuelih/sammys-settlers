import { Portrait } from '../components/Portrait';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Button, Dialog, Panel, useToast } from '../components';
import { BoardSVG } from '../board';
import { waterUnderlayHexes } from '../board/boardModel';
import {
  getAdjacentEdgesToNode,
  getAdjacentNodesToEdge,
  getAdjacentNodesToHex,
} from '../board/coords';
import {
  type BoardModel,
  HEX_DESERT,
  HEX_FOG,
  HEX_GOLD,
  HEX_WATER,
  PIECE_ROAD,
  PIECE_SETTLEMENT,
  PIECE_CITY,
  PIECE_SHIP,
} from '../board/types';
import {
  type DevCardTypeValue,
  type ResourceValue,
  type ResourceSet,
  ChoosePlayerChoice,
  CKProgressCard,
  DevCardType,
  GameState,
  PieceTypeConst,
  Resource,
} from '../protocol';
import {
  CKBarbarianBanner,
  CKCommodityPickDialog,
  CKPanel,
  CKPlayerSummary,
} from '../components/ck';
import {
  type CurrentGame,
  type DiceGainEvent,
  type DevCardInventory,
  type GameLogEntry,
  type PlayerView,
  type TradeActivity,
  CK_TRACK_NAMES,
  PLAYER_COLORS,
  acceptOffer,
  bankTrade,
  buyDevCard,
  cancelBuild,
  choosePlayer,
  clearOffer,
  discard,
  endTurn,
  inventorySize,
  isInitialPlacementState,
  isMyTurn as isMyTurnOf,
  leaveGame,
  makeOffer,
  moveRobber,
  pickMonopoly,
  pickResources,
  playKnight,
  playMonopoly,
  playRoadBuilding,
  playYearOfPlenty,
  putPiece,
  rejectOffer,
  rollDice,
  buildRequest,
  undoLastBuild,
  sendChat,
  useGameStore,
} from '../store/gameStore';
import { useSettingsStore } from '../store/settingsStore';
import { useUiStore } from '../store/uiStore';
import { useTheme } from '../theme/useTheme';
import { playSound } from '../util/sound';
import styles from './GameScreen.module.css';

/** Shared watercolor art for hands, trade chips, and resource choices.
 * @since 2.7.00
 */
function GoodsIcon({ name }: { name: string }): JSX.Element {
  return <img alt="" aria-hidden="true" className={styles.goodsIcon} src={`/goods/${name}.webp`} draggable={false} />;
}

/** Original line symbols used in the game toolbar. */
const HUD_ICON_PATHS: Record<string, JSX.Element> = {
    settings: <><path d="m10 3 4 0 .6 2.5 2 .9 2.2-1.3 2.8 2.8-1.3 2.2.9 2 2.5.6v4l-2.5.6-.9 2 1.3 2.2-2.8 2.8-2.2-1.3-2 .9-.6 2.5h-4l-.6-2.5-2-.9-2.2 1.3-2.8-2.8 1.3-2.2-.9-2-2.5-.6v-4l2.5-.6.9-2-1.3-2.2 2.8-2.8 2.2 1.3 2-.9z" transform="translate(2 0) scale(.83)" /><circle cx="12" cy="12" r="3" /></>,
    sound: <><path d="M3 10h4l5-4v12l-5-4H3zM16 9a5 5 0 0 1 0 6M19 6a9 9 0 0 1 0 12" /></>,
    mute: <><path d="M3 10h4l5-4v12l-5-4H3zM16 9l6 6m0-6-6 6" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2" /></>,
    moon: <path d="M19 16A8 8 0 0 1 8 5a8.5 8.5 0 1 0 11 11Z" />,
    leave: <><path d="M11 4H5v16h6m4-13 5 5-5 5m-6-5h11" /></>,
    compass: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5zM12 1v3m0 16v3M1 12h3m16 0h3" /></>,
};

function HudIcon({ name }: { name: string }): JSX.Element {
  return (
    <svg className={styles.hudIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {HUD_ICON_PATHS[name]}
    </svg>
  );
}

/** Resource picker order + display labels (CLAY..WOOD). */
const RESOURCE_PICK: ReadonlyArray<{ type: ResourceValue; key: string; label: string }> = [
  { type: Resource.CLAY, key: 'clay', label: 'Clay' },
  { type: Resource.ORE, key: 'ore', label: 'Ore' },
  { type: Resource.SHEEP, key: 'sheep', label: 'Sheep' },
  { type: Resource.WHEAT, key: 'wheat', label: 'Wheat' },
  { type: Resource.WOOD, key: 'wood', label: 'Wood' },
];

/** Human-readable dev-card names, keyed by {@link DevCardType}. */
const DEV_CARD_NAMES: Record<number, string> = {
  [DevCardType.KNIGHT]: 'Knight',
  [DevCardType.ROADS]: 'Road Building',
  [DevCardType.DISC]: 'Year of Plenty',
  [DevCardType.MONO]: 'Monopoly',
  [DevCardType.CAP]: 'Capitol (VP)',
  [DevCardType.MARKET]: 'Market (VP)',
  [DevCardType.UNIV]: 'University (VP)',
  [DevCardType.TEMPLE]: 'Temple (VP)',
  [DevCardType.CHAPEL]: 'Chapel (VP)',
};

/** A CLAY..WOOD count map keyed by resource value, for the picker dialogs. */
type ResourceTally = Partial<Record<ResourceValue, number>>;

/** Total resources in a tally. */
function tallyTotal(t: ResourceTally): number {
  return RESOURCE_PICK.reduce((sum, r) => sum + (t[r.type] ?? 0), 0);
}

/** The local player's hand as a {@link ResourceTally}. */
function handTally(view: PlayerView): ResourceTally {
  return {
    [Resource.CLAY]: view.resources.clay,
    [Resource.ORE]: view.resources.ore,
    [Resource.SHEEP]: view.resources.sheep,
    [Resource.WHEAT]: view.resources.wheat,
    [Resource.WOOD]: view.resources.wood,
  };
}

/** Build costs as resource-count deltas (positive = required). */
const COSTS = {
  road: { clay: 1, wood: 1 },
  ship: { sheep: 1, wood: 1 },
  settlement: { clay: 1, wood: 1, sheep: 1, wheat: 1 },
  city: { ore: 3, wheat: 2 },
} as const;

function canAfford(view: PlayerView, cost: Partial<Record<keyof PlayerView['resources'], number>>): boolean {
  return (Object.keys(cost) as (keyof PlayerView['resources'])[]).every(
    (k) => view.resources[k] >= (cost[k] ?? 0),
  );
}

/** Metadata for a protocol resource value. */
function resourceInfo(type: ResourceValue): (typeof RESOURCE_PICK)[number] {
  const found = RESOURCE_PICK.find((r) => r.type === type);
  if (found === undefined) {
    throw new Error(`unknown resource type ${type}`);
  }
  return found;
}

/** Current count of a resource in a player's hand. */
function resourceCount(view: PlayerView, type: ResourceValue): number {
  return view.resources[resourceInfo(type).key as keyof PlayerView['resources']] ?? 0;
}

/** True if the player's hand can pay every positive amount in {@code tally}. */
function canPayTally(view: PlayerView, tally: ResourceTally): boolean {
  return RESOURCE_PICK.every((r) => (tally[r.type] ?? 0) <= resourceCount(view, r.type));
}

/** True when two numeric arrays have identical ordered contents. */
function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((n, i) => n === b[i]);
}

/** Maritime ports owned by a player, derived from settlements/cities on port corners. */
function ownedMaritimePorts(cg: CurrentGame): { misc: boolean; resources: Set<ResourceValue> } {
  const owned = { misc: false, resources: new Set<ResourceValue>() };
  if (cg.board === null || cg.mySeat < 0) {
    return owned; // <--- Early return: no board or local seat ---
  }
  const myStructureNodes = new Set(
    cg.pieces
      .filter((p) => p.playerNumber === cg.mySeat && (p.ptype === PIECE_SETTLEMENT || p.ptype === PIECE_CITY))
      .map((p) => p.coord),
  );
  for (const port of cg.board.ports) {
    const [a, b] = getAdjacentNodesToEdge(port.edge);
    if (!myStructureNodes.has(a) && !myStructureNodes.has(b)) {
      continue;
    }
    if (port.ptype <= 0) {
      owned.misc = true;
    } else {
      const resource = RESOURCE_PICK[port.ptype - 1]?.type;
      if (resource !== undefined) {
        owned.resources.add(resource);
      }
    }
  }
  return owned;
}

interface MaritimeOption {
  ratio: number;
  label: string;
  detail: string;
}

/** Legal bank/port ratios for the selected give resource, best first. */
function maritimeOptions(cg: CurrentGame, give: ResourceValue): MaritimeOption[] {
  const owned = ownedMaritimePorts(cg);
  const resource = resourceInfo(give);
  const out: MaritimeOption[] = [];
  if (owned.resources.has(give)) {
    out.push({ ratio: 2, label: `2:1 ${resource.label} port`, detail: `Use your ${resource.label} harbor.` });
  }
  if (owned.misc) {
    out.push({ ratio: 3, label: '3:1 port', detail: 'Use your generic harbor.' });
  }
  out.push({ ratio: 4, label: '4:1 bank', detail: 'Trade with the bank.' });
  return out;
}

/** Human-readable owned-port summary for the trade panel. */
function maritimeSummary(cg: CurrentGame): string {
  const owned = ownedMaritimePorts(cg);
  const parts: string[] = [];
  if (owned.misc) {
    parts.push('3:1');
  }
  for (const r of RESOURCE_PICK) {
    if (owned.resources.has(r.type)) {
      parts.push(`${r.label} 2:1`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'No ports owned';
}

/** The 2-3 nodes adjacent to {@code node} (the far ends of its incident edges). */
function adjacentNodes(node: number): number[] {
  const out: number[] = [];
  for (const e of getAdjacentEdgesToNode(node)) {
    const [a, b] = getAdjacentNodesToEdge(e);
    out.push(a === node ? b : a);
  }
  return out;
}

/** True if {@code node} is a corner of at least one land (non-water) hex. */
function nodeBordersLand(board: BoardModel, node: number): boolean {
  for (const hex of board.hexes) {
    if (hex.hexType === HEX_WATER) continue;
    if (getAdjacentNodesToHex(hex.coord).indexOf(node) !== -1) {
      return true;
    }
  }
  return false;
}

/**
 * Settlement nodes the local player may legally place on: from the server's
 * potential-settlement set, keep only nodes that border land and satisfy the
 * distance rule (no settlement/city on the node or any node adjacent to it).
 * Mirrors the server's checks so we never offer a placement it would reject.
 */
function legalSettlementNodes(cg: CurrentGame): number[] {
  const board = cg.board;
  const blocked = new Set<number>();
  for (const p of cg.pieces) {
    if (p.ptype === PIECE_SETTLEMENT || p.ptype === PIECE_CITY) {
      blocked.add(p.coord);
      for (const adj of adjacentNodes(p.coord)) blocked.add(adj);
    }
  }
  return cg.potentialNodes.filter(
    (n) => !blocked.has(n) && (board === null || nodeBordersLand(board, n)),
  );
}

/** Node coords of the local player's settlements (upgradeable to cities). */
function mySettlementNodes(cg: CurrentGame): number[] {
  return cg.pieces
    .filter((p) => p.ptype === PIECE_SETTLEMENT && p.playerNumber === cg.mySeat)
    .map((p) => p.coord);
}

/**
 * True if {@code edge} borders at least one land hex (so a road may be built
 * there). On the sea board, edges bordering only water are ship-only and a road
 * placement there is rejected by the server. An edge borders a hex exactly when
 * both its endpoint nodes are corners of that hex.
 */
function edgeBordersLand(board: BoardModel, edge: number): boolean {
  const [n1, n2] = getAdjacentNodesToEdge(edge);
  for (const hex of board.hexes) {
    if (hex.hexType === HEX_WATER) continue;
    const corners = getAdjacentNodesToHex(hex.coord);
    if (corners.indexOf(n1) !== -1 && corners.indexOf(n2) !== -1) {
      return true;
    }
  }
  return false;
}

/** True if {@code edge} borders at least one water hex. */
function edgeBordersWater(board: BoardModel, edge: number): boolean {
  // The server sends land hexes only. Off-board space is water as well.
  const [n1, n2] = getAdjacentNodesToEdge(edge);
  let land = 0;
  for (const hex of board.hexes) {
    if (hex.hexType === HEX_WATER) continue;
    const corners = getAdjacentNodesToHex(hex.coord);
    if (corners.includes(n1) && corners.includes(n2)) ++land;
  }
  return land < 2;
}

/** The pirate blocks ship placement along all six edges of its current hex. */
function edgeTouchesPirate(board: BoardModel, edge: number): boolean {
  if (board.pirateHex <= 0) return false;
  const corners = getAdjacentNodesToHex(board.pirateHex);
  const [a, b] = getAdjacentNodesToEdge(edge);
  return corners.includes(a) && corners.includes(b);
}

/** Stop extending a route through another player's building. */
function blockedRouteNodes(cg: CurrentGame): Set<number> {
  return new Set(cg.pieces
    .filter((p) => p.playerNumber !== cg.mySeat && (p.ptype === PIECE_SETTLEMENT || p.ptype === PIECE_CITY))
    .map((p) => p.coord));
}

/** True when a packed options summary explicitly enables a boolean option. */
function optionEnabled(options: string, key: string): boolean {
  return new RegExp(`(?:^|,)${key}=[tTyY]`).test(options);
}

/** True when this game looks like a sea-board / ship-capable game. */
function gameSupportsShips(cg: CurrentGame): boolean {
  if (optionEnabled(cg.options, 'SBL')) {
    return true;
  }
  if (cg.options.includes('_SC_SEAC') || cg.options.includes('_SC_PIRI')) {
    return true;
  }
  const board = cg.board;
  return board !== null && (board.pirateHex > 0 || board.hexes.some((hex) => hex.hexType === HEX_WATER));
}

/** True when the Ship build control should be visible. */
function canBuildShips(cg: CurrentGame, view: PlayerView | null): boolean {
  return view !== null && view.ships > 0 && gameSupportsShips(cg);
}

/** True when the Undo Build/Move option is enabled and this state can ask the server to undo. */
function canRequestUndo(cg: CurrentGame, isMyTurn: boolean): boolean {
  if (!isMyTurn || !optionEnabled(cg.options, 'UB')) {
    return false;
  }
  const stateAllowsUndo =
    cg.gameState === GameState.PLAY1 ||
    cg.gameState === GameState.SPECIAL_BUILDING ||
    cg.gameState === GameState.PLACING_FREE_ROAD2;
  return stateAllowsUndo && cg.pieces.some((p) => p.playerNumber === cg.mySeat);
}

/** Any visible dev/progress-card count blocks the no-choice auto-roll timer. */
function hasAnyPreRollCards(cg: CurrentGame): boolean {
  return cg.playerViews.some(
    (view) => view.seated && (view.devCardCount > 0 || view.ck.progressCards > 0),
  );
}

/** Edge coords already occupied by a road or ship. */
function occupiedEdges(cg: CurrentGame): Set<number> {
  const s = new Set<number>();
  for (const p of cg.pieces) {
    if (p.ptype === PIECE_ROAD || p.ptype === PIECE_SHIP) {
      s.add(p.coord);
    }
  }
  return s;
}

/**
 * A superset of the local player's legal road edges: empty edges adjacent to
 * any of their settlements/cities or touching their existing roads. The server
 * is authoritative and rejects truly-illegal placements, so a generous set is
 * fine for highlighting.
 */
function legalRoadEdges(cg: CurrentGame): number[] {
  const occupied = occupiedEdges(cg);
  const blocked = blockedRouteNodes(cg);
  const candidates = new Set<number>();
  // Edges adjacent to my settlement/city nodes.
  for (const p of cg.pieces) {
    if ((p.ptype === PIECE_SETTLEMENT || p.ptype === PIECE_CITY) && p.playerNumber === cg.mySeat) {
      for (const e of getAdjacentEdgesToNode(p.coord)) candidates.add(e);
    }
  }
  // Edges touching the endpoints of my existing roads.
  for (const p of cg.pieces) {
    if (p.ptype === PIECE_ROAD && p.playerNumber === cg.mySeat) {
      for (const node of getAdjacentNodesToEdge(p.coord)) {
        if (blocked.has(node)) continue;
        for (const e of getAdjacentEdgesToNode(node)) candidates.add(e);
      }
    }
  }
  const board = cg.board;
  return [...candidates].filter(
    (e) => !occupied.has(e) && (board === null || edgeBordersLand(board, e)),
  );
}

/**
 * A generous legal ship-edge superset: empty water/coastal edges adjacent to
 * the local player's settlements/cities or existing ships. Per Seafarers,
 * ships extend shipping routes; roads do not directly extend ships.
 */
function legalShipEdges(cg: CurrentGame): number[] {
  if (!gameSupportsShips(cg)) {
    return [];
  }
  const occupied = occupiedEdges(cg);
  const blocked = blockedRouteNodes(cg);
  const candidates = new Set<number>();
  for (const p of cg.pieces) {
    if ((p.ptype === PIECE_SETTLEMENT || p.ptype === PIECE_CITY) && p.playerNumber === cg.mySeat) {
      for (const e of getAdjacentEdgesToNode(p.coord)) candidates.add(e);
    }
  }
  for (const p of cg.pieces) {
    if (p.ptype === PIECE_SHIP && p.playerNumber === cg.mySeat) {
      for (const node of getAdjacentNodesToEdge(p.coord)) {
        if (blocked.has(node)) continue;
        for (const e of getAdjacentEdgesToNode(node)) candidates.add(e);
      }
    }
  }
  const board = cg.board;
  return [...candidates].filter(
    (e) => !occupied.has(e) && (board === null || (edgeBordersWater(board, e) && !edgeTouchesPirate(board, e))),
  );
}

/** Merge edge lists into insertion-order unique coords. */
function uniqueEdges(...lists: number[][]): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  for (const list of lists) {
    for (const edge of list) {
      if (!seen.has(edge)) {
        seen.add(edge);
        out.push(edge);
      }
    }
  }
  return out;
}

/** Legal free-route edges: Road Building can be road, ship, or one of each. */
function legalRouteEdges(cg: CurrentGame): number[] {
  const view = cg.playerViews[cg.mySeat];
  return uniqueEdges(view.roads > 0 ? legalRoadEdges(cg) : [], view.ships > 0 ? legalShipEdges(cg) : []);
}

/** Pick the route piece to place on a highlighted initial/free-route edge. */
function routeAction(cg: CurrentGame, edge: number, initial: boolean): PendingBoardAction {
  const board = cg.board;
  const view = cg.playerViews[cg.mySeat];
  const road = view.roads > 0 && (initial ? board === null || edgeBordersLand(board, edge) : legalRoadEdges(cg).includes(edge));
  const ship = view.ships > 0 && gameSupportsShips(cg) &&
    (initial
      ? board === null || (edgeBordersWater(board, edge) && !edgeTouchesPirate(board, edge))
      : legalShipEdges(cg).includes(edge));
  return {
    kind: 'piece',
    pieceType: road ? PieceTypeConst.ROAD : PieceTypeConst.SHIP,
    coord: edge,
    ...(road && ship ? { alternatePieceType: PieceTypeConst.SHIP } : {}),
  };
}

/** Initial route edges: empty land or sea/coastal edges touching the settlement. */
function initialRouteEdges(cg: CurrentGame): number[] {
  if (cg.lastInitSettlement === null) return [];
  const occupied = occupiedEdges(cg);
  const board = cg.board;
  const view = cg.playerViews[cg.mySeat];
  return getAdjacentEdgesToNode(cg.lastInitSettlement).filter(
    (e) =>
      !occupied.has(e) &&
      ((view.roads > 0 && (board === null || edgeBordersLand(board, e))) ||
        (view.ships > 0 && gameSupportsShips(cg) &&
          (board === null || (edgeBordersWater(board, e) && !edgeTouchesPirate(board, e))))),
  );
}

/**
 * Placement highlights + click handlers for the current state, when it is the
 * local player's turn. Returns empty/no-op when there's nothing to place.
 */
interface Highlights {
  nodes: number[];
  edges: number[];
  /** Hex coords made clickable for robber/pirate placement. */
  hexes?: number[];
  onNodeClick?: (coord: number) => PendingBoardAction;
  onEdgeClick?: (coord: number) => PendingBoardAction;
  /** When set, hexes become clickable (robber/pirate placement). */
  onHexClick?: (coord: number) => PendingBoardAction;
}

type PendingBoardAction =
  | { kind: 'piece'; pieceType: number; coord: number; alternatePieceType?: number }
  | { kind: 'robber'; coord: number; isPirate: boolean };

/** Land hexes the robber can move to, mirroring SOCGame.canMoveRobber. */
function legalRobberHexes(cg: CurrentGame): number[] {
  const board = cg.board;
  if (board === null) {
    return []; // <--- Early return: no board to target ---
  }
  const desertBlocked = optionEnabled(cg.options, 'RD');
  return board.hexes
    .filter((hex) => {
      if (hex.coord === board.robberHex) return false;
      if (hex.hexType === HEX_FOG || hex.hexType === HEX_WATER) return false;
      if (hex.hexType === HEX_DESERT && desertBlocked) return false;
      return (
        hex.hexType === HEX_DESERT ||
        hex.hexType === HEX_GOLD ||
        (hex.hexType >= 1 && hex.hexType <= 5)
      );
    })
    .map((hex) => hex.coord);
}

/** Water hexes the pirate can move to, mirroring SOCGame.canMovePirate. */
function legalPirateHexes(cg: CurrentGame): number[] {
  const board = cg.board;
  if (board === null) {
    return []; // <--- Early return: no board to target ---
  }
  return [...board.hexes, ...waterUnderlayHexes(board)]
    .filter((hex) => hex.hexType === HEX_WATER && hex.coord !== board.pirateHex)
    .map((hex) => hex.coord);
}

function computeHighlights(cg: CurrentGame): Highlights {
  if (!isMyTurnOf(cg)) return { nodes: [], edges: [] };
  const st = cg.gameState;
  // Initial settlement / second / third
  if (st === GameState.START1A || st === GameState.START2A || st === GameState.START3A) {
    const initialPiece =
      st === GameState.START2A && cg.isCKGame ? PieceTypeConst.CITY : PieceTypeConst.SETTLEMENT;
    return {
      nodes: legalSettlementNodes(cg),
      edges: [],
      onNodeClick: (c) => ({ kind: 'piece', pieceType: initialPiece, coord: c }),
    };
  }
  // Initial road
  if (st === GameState.START1B || st === GameState.START2B || st === GameState.START3B) {
    return {
      nodes: [],
      edges: initialRouteEdges(cg),
      onEdgeClick: (c) => routeAction(cg, c, true),
    };
  }
  // Normal placement after a build request
  if (st === GameState.PLACING_SETTLEMENT) {
    return {
      nodes: legalSettlementNodes(cg),
      edges: [],
      onNodeClick: (c) => ({ kind: 'piece', pieceType: PieceTypeConst.SETTLEMENT, coord: c }),
    };
  }
  if (st === GameState.PLACING_ROAD) {
    return {
      nodes: [],
      edges: legalRoadEdges(cg),
      onEdgeClick: (c) => ({ kind: 'piece', pieceType: PieceTypeConst.ROAD, coord: c }),
    };
  }
  if (st === GameState.PLACING_SHIP) {
    return {
      nodes: [],
      edges: legalShipEdges(cg),
      onEdgeClick: (c) => ({ kind: 'piece', pieceType: PieceTypeConst.SHIP, coord: c }),
    };
  }
  if (st === GameState.PLACING_FREE_ROAD1 || st === GameState.PLACING_FREE_ROAD2) {
    return {
      nodes: [],
      edges: legalRouteEdges(cg),
      onEdgeClick: (c) => routeAction(cg, c, false),
    };
  }
  if (st === GameState.PLACING_CITY) {
    return {
      nodes: mySettlementNodes(cg),
      edges: [],
      onNodeClick: (c) => ({ kind: 'piece', pieceType: PieceTypeConst.CITY, coord: c }),
    };
  }
  // Robber / pirate placement: click a hex to move it (positive coord robber,
  // negated to a pirate move by moveRobber()).
  if (st === GameState.PLACING_ROBBER) {
    return {
      nodes: [],
      edges: [],
      hexes: legalRobberHexes(cg),
      onHexClick: (c) => ({ kind: 'robber', coord: c, isPirate: false }),
    };
  }
  if (st === GameState.PLACING_PIRATE) {
    return {
      nodes: [],
      edges: [],
      hexes: legalPirateHexes(cg),
      onHexClick: (c) => ({ kind: 'robber', coord: c, isPirate: true }),
    };
  }
  return { nodes: [], edges: [] };
}

function coordLabel(coord: number): string {
  return `0x${(coord & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`;
}

function pendingPieceName(pieceType: number): string {
  switch (pieceType) {
    case PieceTypeConst.ROAD:
      return 'road';
    case PieceTypeConst.SETTLEMENT:
      return 'settlement';
    case PieceTypeConst.CITY:
      return 'city';
    case PieceTypeConst.SHIP:
      return 'ship';
    default:
      return 'piece';
  }
}

function pendingActionLabel(action: PendingBoardAction): string {
  if (action.kind === 'robber') {
    return `${action.isPirate ? 'pirate' : 'robber'} to ${coordLabel(action.coord)}`;
  }
  return `${pendingPieceName(action.pieceType)} at ${coordLabel(action.coord)}`;
}

function executePendingBoardAction(action: PendingBoardAction): void {
  if (action.kind === 'robber') {
    moveRobber(action.coord, action.isPirate);
  } else {
    putPiece(action.pieceType, action.coord);
  }
}

/**
 * Human-readable label for a numeric {@link GameState}. Covers the core-loop
 * states the web client reaches in Phase 3; unknown values fall back to the
 * raw number so nothing silently disappears.
 */
function gameStateLabel(state: number, cg?: CurrentGame): string {
  switch (state) {
    case GameState.NEW:
      return 'Setting up';
    case GameState.READY:
      return 'Ready';
    case GameState.START1A:
      return 'Initial placement: first settlement';
    case GameState.START1B:
      return 'Initial placement: first road';
    case GameState.START2A:
      return cg?.isCKGame ? 'Initial placement: second city' : 'Initial placement: second settlement';
    case GameState.START2B:
      return 'Initial placement: second road';
    case GameState.START3A:
      return 'Initial placement: third settlement';
    case GameState.START3B:
      return 'Initial placement: third road';
    case GameState.ROLL_OR_CARD:
      return 'Roll dice or play a card';
    case GameState.PLAY1:
      return 'Build, trade, or buy';
    case GameState.PLACING_ROAD:
      return 'Placing a road';
    case GameState.PLACING_SETTLEMENT:
      return 'Placing a settlement';
    case GameState.PLACING_CITY:
      return 'Placing a city';
    case GameState.PLACING_SHIP:
      return 'Placing a ship';
    case GameState.PLACING_ROBBER:
      return 'Moving the robber';
    case GameState.PLACING_PIRATE:
      return 'Moving the pirate';
    case GameState.PLACING_FREE_ROAD1:
    case GameState.PLACING_FREE_ROAD2:
      return 'Placing a free road';
    case GameState.WAITING_FOR_DISCARDS:
      return 'Waiting for discards';
    case GameState.WAITING_FOR_ROB_CHOOSE_PLAYER:
      return 'Choosing a player to rob';
    case GameState.WAITING_FOR_DISCOVERY:
      return 'Choosing Year of Plenty resources';
    case GameState.WAITING_FOR_MONOPOLY:
      return 'Choosing a Monopoly resource';
    case GameState.WAITING_FOR_ROBBER_OR_PIRATE:
      return 'Choosing robber or pirate';
    case GameState.WAITING_FOR_PICK_GOLD_RESOURCE:
      return 'Picking a gold-hex resource';
    case GameState.SPECIAL_BUILDING:
      return 'Special building phase';
    case GameState.OVER:
      return 'Game over';
    default:
      return `State ${state}`;
  }
}

/** Resource breakdown rows for the local player's hand, in canonical order. */
const RESOURCE_ROWS: ReadonlyArray<{ key: keyof PlayerView['resources']; label: string }> = [
  { key: 'clay', label: 'Clay' },
  { key: 'ore', label: 'Ore' },
  { key: 'sheep', label: 'Sheep' },
  { key: 'wheat', label: 'Wheat' },
  { key: 'wood', label: 'Wood' },
];

const COMMODITY_ROWS: ReadonlyArray<{
  key: keyof PlayerView['ck']['commodities'];
  label: string;
}> = [
  { key: 'cloth', label: 'Cloth' },
  { key: 'coin', label: 'Coin' },
  { key: 'paper', label: 'Paper' },
];

const pieceColors = ['blue', 'red', 'green', 'orange', 'purple', 'brown'];

function pieceIcon(kind: string, seat: number): string {
  return `/board-pieces/${kind}-${pieceColors[seat] ?? 'blue'}.webp`;
}

/** One per-seat player panel. */
function PlayerPanel({
  view,
  isCurrent,
  isMe,
  ckEnabled = false,
  metropolisTracks = [],
}: {
  view: PlayerView;
  isCurrent: boolean;
  isMe: boolean;
  /** True in a Cities & Knights game: show the compact C&K summary. */
  ckEnabled?: boolean;
  /** C&K improvement-track indexes whose metropolis this player owns. */
  metropolisTracks?: number[];
}): JSX.Element {
  const pn = view.playerNumber;
  const displayName = view.seated ? view.name : `Seat ${pn + 1}`;
  const vpTitle = victoryPointTitle(view, ckEnabled, metropolisTracks);
  return (
    <li
      className={`${styles.playerPanel} ${isCurrent ? styles.playerCurrent : ''}`}
      data-testid={`player-panel-${pn}`}
      data-current={isCurrent ? 'true' : 'false'}
      data-seated={view.seated ? 'true' : 'false'}
      data-robot={view.isRobot ? 'true' : 'false'}
      style={{ ['--seat-color' as string]: view.color }}
    >
      <div className={styles.playerHead}>
        <span
          className={styles.avatar}
          data-testid={`player-swatch-${pn}`}
          style={{ backgroundColor: view.color }}
        >
          {view.seated ? <Portrait seat={pn} name={displayName} editable /> : pn + 1}
        </span>
        <span className={styles.playerName} data-testid={`player-name-${pn}`}>
          {displayName}
          {view.isRobot && <span className={styles.botTag}> (bot)</span>}
          {isMe && <span className={styles.youTag}> (you)</span>}
        </span>
        <span className={styles.vp} data-testid={`player-vp-${pn}`} title={vpTitle}>
          {view.vp} VP
        </span>
      </div>

      <div className={styles.playerStats}>
        <span className={styles.stat} data-testid={`player-resources-${pn}`} title="Resource cards">
          <img className={styles.statIcon} alt="" src="/board-pieces/cards.webp" />
          <span className={styles.statValue}>{view.resourceTotal}</span>
        </span>
        {!ckEnabled && (
          <span className={styles.stat} title="Development cards">
            <img className={styles.statIcon} alt="" src="/board-pieces/scroll.webp" />
            <span className={styles.statValue}>{view.devCardCount}</span>
          </span>
        )}
        {!ckEnabled && (
          <span className={styles.stat} title="Knights played">
            <img className={styles.statIcon} alt="" src="/board-pieces/helmet.webp" />
            <span className={styles.statValue}>{view.knights}</span>
          </span>
        )}
        <span className={styles.statDivider} aria-hidden="true" />
        <span className={styles.piece} title="Roads remaining">
          <img className={styles.statIcon} alt="" src="/board-pieces/road.webp" /> {view.roads}
        </span>
        <span className={styles.piece} title="Settlements remaining">
          <img className={styles.statIcon} alt="" src={pieceIcon("settlement", pn)} /> {view.settlements}
        </span>
        <span className={styles.piece} title="Cities remaining">
          <img className={styles.statIcon} alt="" src={pieceIcon("city", pn)} /> {view.cities}
        </span>
        <span className={styles.piece} title="Ships remaining">
          <img className={styles.statIcon} alt="" src={pieceIcon("ship", pn)} /> {view.ships}
        </span>
      </div>

      <div className={styles.awards}>
        {view.longestRoad && (
          <span className={styles.award} data-testid={`award-lr-${pn}`}>
            Longest Road
          </span>
        )}
        {!ckEnabled && view.largestArmy && (
          <span className={styles.award} data-testid={`award-la-${pn}`}>
            Largest Army
          </span>
        )}
        {metropolisTracks.map((track) => (
          <span
            key={track}
            className={styles.award}
            data-testid={`ck-player-metropolis-${pn}-${track}`}
          >
            {CK_TRACK_NAMES[track]} Metropolis
          </span>
        ))}
      </div>

      {ckEnabled && view.seated && <CKPlayerSummary view={view} />}
    </li>
  );
}

function victoryPointTitle(
  view: PlayerView,
  ckEnabled: boolean,
  metropolisTracks: readonly number[],
): string {
  const settlementsBuilt = Math.max(0, 5 - view.settlements);
  const citiesBuilt = Math.max(0, 4 - view.cities);
  const parts = [
    `Total: ${view.vp} VP`,
    `Settlements: ${settlementsBuilt}`,
    `Cities: ${citiesBuilt * 2}`,
  ];
  if (view.longestRoad) parts.push('Longest Road/Route: 2');
  if (!ckEnabled && view.largestArmy) parts.push('Largest Army: 2');
  if (metropolisTracks.length > 0) parts.push(`Metropolis: ${metropolisTracks.length * 2}`);
  if (ckEnabled && view.ck.vpProgressCards.length > 0) {
    parts.push(`Revealed progress VP: ${view.ck.vpProgressCards.length}`);
  }
  return parts.join('\n');
}

/** The local player's hand as a row of resource "cards" in the action bar. */
function MyResources({
  view,
  showCommodities = false,
}: {
  view: PlayerView;
  showCommodities?: boolean;
}): JSX.Element {
  return (
    <div className={styles.myResources} data-testid="my-resources">
      {RESOURCE_ROWS.map(({ key, label }) => (
        <span
          key={key}
          className={`${styles.resCard} ${view.resources[key] === 0 ? styles.resCardEmpty : ''}`}
          data-testid={`my-res-${key}`}
          data-resource={key}
          title={label}
          aria-label={`${label}: ${view.resources[key]}`}
        >
          <span className={styles.resIcon} aria-hidden="true">
            <GoodsIcon name={key} />
          </span>
          <span className={styles.resValue}>{view.resources[key]}</span>
        </span>
      ))}
      {showCommodities && (
        <>
          <span className={styles.commodityDivider} aria-hidden="true" />
          {COMMODITY_ROWS.map(({ key, label }) => (
            <span
              key={key}
              className={`${styles.resCard} ${styles.commodityCard} ${
                view.ck.commodities[key] === 0 ? styles.resCardEmpty : ''
              }`}
              data-testid={`my-commodity-${key}`}
              data-commodity={key}
              title={label}
              aria-label={`${label}: ${view.ck.commodities[key]}`}
            >
              <span className={styles.resIcon} aria-hidden="true">
                <GoodsIcon name={key} />
              </span>
              <span className={styles.resValue}>{view.ck.commodities[key]}</span>
            </span>
          ))}
        </>
      )}
    </div>
  );
}

/**
 * A scrolling game log; auto-scrolls to the newest line. Player chat lines
 * (kind 'chat') are rendered with the speaker's nickname and a distinct style;
 * server/announcement lines render as plain text.
 */
function GameLog({ lines }: { lines: readonly GameLogEntry[] }): JSX.Element {
  const logRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    // Scroll only the log container itself (scrollIntoView would also scroll
    // every scrollable ancestor, yanking the whole sidebar to the bottom).
    const log = logRef.current;
    if (log != null) {
      log.scrollTop = log.scrollHeight;
    }
  }, [lines.length]);
  return (
    <div ref={logRef} className={styles.log} data-testid="game-log" role="log" aria-live="polite">
      {lines.length === 0 ? (
        <p className={styles.logEmpty}>No game messages yet.</p>
      ) : (
        lines.map((line, i) => (
          <p
            key={i}
            className={`${styles.logLine} ${line.kind === 'chat' ? styles.logChat : ''}`}
            data-kind={line.kind}
          >
            {line.kind === 'chat' && line.nickname != null && (
              <span className={styles.logNick}>{line.nickname}: </span>
            )}
            {line.text}
          </p>
        ))
      )}
    </div>
  );
}

/**
 * Chat input row under the game log: a text field + Send button. Enter sends
 * (and is swallowed so it can't trigger board/global shortcuts or submit other
 * forms); empty/whitespace-only messages are never sent.
 */
function ChatInput(): JSX.Element {
  const [text, setText] = useState('');

  const submit = (): void => {
    if (text.trim() === '') {
      return; // <--- Early return: nothing to send ---
    }
    sendChat(text);
    setText('');
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    // Keep key events inside the chat field so they never reach board/global
    // shortcut handlers while typing.
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className={styles.chatRow}>
      <input
        className={styles.chatInput}
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Send a message…"
        aria-label="Chat message"
        data-testid="chat-input"
        autoComplete="off"
        spellCheck={false}
      />
      <Button
        size="sm"
        variant="secondary"
        data-testid="chat-send"
        disabled={text.trim() === ''}
        onClick={submit}
      >
        Send
      </Button>
    </div>
  );
}

/** Compute the name to show for the current player in the turn banner. */
function currentPlayerName(cg: CurrentGame): string {
  const pn = cg.currentPlayerNumber;
  if (pn < 0 || pn >= cg.playerViews.length) {
    return '—';
  }
  const v = cg.playerViews[pn];
  return v.seated ? v.name : `Seat ${pn + 1}`;
}

/**
 * The live in-game view: SVG board, per-seat player panels, a turn/state
 * banner, the dice display, the local hand breakdown, and a scrolling log.
 *
 * Display-only for now: the board is rendered with {@code interactive={false}}
 * and no build/roll controls are wired. Interaction hooks (legal node/edge
 * highlights, click handlers, roll/end-turn buttons) are deliberately left for
 * the next phase; the data they need (potentialNodes, mySeat, currentPlayer)
 * is already in the store.
 */
/**
 * Observe in-game state changes and emit feedback for them (Phase 6 polish):
 *
 *  - a `roll` sound + an incrementing roll-sequence number (drives the dice
 *    tumble animation) whenever a fresh dice total appears;
 *  - a `build` sound whenever a new piece is added to the board (placement);
 *  - a `turn` sound when it becomes the local player's turn.
 *
 * All sounds are gated inside {@link playSound} by the global sound setting, so
 * this only decides *when* to play. Returns the current roll sequence so the
 * dice display can replay its animation on each new roll. Safe to call with a
 * null game (no-ops, returns 0).
 */
function useGameFeedback(cg: CurrentGame | null): number {
  const [rollSeq, setRollSeq] = useState(0);
  const prevDice = useRef<CurrentGame['lastDice']>(null);
  const prevPieceCount = useRef<number>(0);
  const prevMyTurn = useRef<boolean>(false);
  const prevGameName = useRef<string | null>(null);

  const dice = cg?.lastDice ?? null;
  const pieceCount = cg?.pieces.length ?? 0;
  const myTurn = cg != null && cg.mySeat >= 0 && cg.mySeat === cg.currentPlayerNumber;
  const gameName = cg?.gameName ?? null;

  useEffect(() => {
    // Reset baselines when switching games so we don't fire on initial sync.
    if (gameName !== prevGameName.current) {
      prevGameName.current = gameName;
      prevDice.current = dice;
      prevPieceCount.current = pieceCount;
      prevMyTurn.current = myTurn;
      return; // <--- Early return: new game baseline established ---
    }

    // Each roll produces a new result, even when its total matches the previous roll.
    if (dice !== null && dice !== prevDice.current) {
      playSound('roll');
      setRollSeq((n) => n + 1);
    }
    prevDice.current = dice;

    // Piece placement: the board piece count grew.
    if (pieceCount > prevPieceCount.current) {
      playSound('build');
    }
    prevPieceCount.current = pieceCount;

    // Your turn: transition from not-my-turn to my-turn.
    if (myTurn && !prevMyTurn.current) {
      playSound('turn');
    }
    prevMyTurn.current = myTurn;
  }, [gameName, dice, pieceCount, myTurn]);

  return rollSeq;
}

export function GameScreen(): JSX.Element | null {
  const cg = useGameStore((s) => s.currentGame);
  const error = useGameStore((s) => s.error);
  const setError = useGameStore((s) => s.setError);
  const notice = useGameStore((s) => s.notice);
  const setNotice = useGameStore((s) => s.setNotice);
  const { showToast } = useToast();

  // Leaving a game in progress is destructive (the seat is abandoned), so the
  // header Leave button asks for confirmation first.
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [pendingBoardAction, setPendingBoardAction] = useState<PendingBoardAction | null>(null);
  const [mobilePanel, setMobilePanel] = useState<'players' | 'trade' | 'cards' | 'log' | null>('players');

  useEffect(() => {
    if (error != null && error !== '') {
      showToast(error, { variant: 'danger' });
      setError(undefined);
    }
  }, [error, showToast, setError]);

  // Non-error notices (e.g. C&K Defender of Catan) toast as successes.
  useEffect(() => {
    if (notice != null && notice !== '') {
      showToast(notice, { variant: 'success' });
      setNotice(undefined);
    }
  }, [notice, showToast, setNotice]);

  // Sound + dice-roll feedback derived from observed state changes. Must be
  // called before any early return to obey the Rules of Hooks; it tolerates a
  // null game internally.
  const rollSeq = useGameFeedback(cg);

  const gameName = cg?.gameName ?? null;
  const gameState = cg?.gameState ?? null;
  const currentPlayerNumber = cg?.currentPlayerNumber ?? null;

  useEffect(() => {
    setPendingBoardAction(null);
  }, [gameName, gameState, currentPlayerNumber]);

  useEffect(() => {
    if (
      cg === null ||
      cg.mySeat < 0 ||
      cg.mySeat !== cg.currentPlayerNumber ||
      cg.gameState !== GameState.ROLL_OR_CARD ||
      hasAnyPreRollCards(cg)
    ) {
      return undefined;
    }
    const timeout = window.setTimeout(() => rollDice(), 3000);
    return () => window.clearTimeout(timeout);
  }, [cg]);

  // Rail controls (settings / sound / theme), since the app header is hidden
  // while a game is in progress (immersive mode).
  const soundEnabled = useSettingsStore((s) => s.soundEnabled);
  const setSoundEnabled = useSettingsStore((s) => s.setSoundEnabled);
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen);
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const highlights = useMemo(() => cg === null ? null : computeHighlights(cg), [cg]);
  const boardColors = useMemo(() => [...PLAYER_COLORS], []);

  if (cg === null || highlights === null) {
    return null; // <--- Early return: no joined game ---
  }

  const myView = cg.mySeat >= 0 ? cg.playerViews[cg.mySeat] : null;
  const isMyTurn = cg.mySeat >= 0 && cg.mySeat === cg.currentPlayerNumber;
  const hl = highlights;
  const interactive =
    isMyTurn &&
    (hl.nodes.length > 0 || hl.edges.length > 0 || (hl.hexes?.length ?? 0) > 0);

  const currentColor =
    cg.currentPlayerNumber >= 0 && cg.currentPlayerNumber < cg.playerViews.length
      ? cg.playerViews[cg.currentPlayerNumber].color
      : 'transparent';

  const confirmPendingBoardAction = (alternate = false): void => {
    if (pendingBoardAction === null) {
      return;
    }
    const action = pendingBoardAction;
    setPendingBoardAction(null);
    executePendingBoardAction(
      alternate && action.kind === 'piece' && action.alternatePieceType !== undefined
        ? { ...action, pieceType: action.alternatePieceType }
        : action,
    );
  };

  return (
    <div className={styles.wrap} data-testid="game-started">
      {/* Slim icon rail (replaces the app header while in-game) */}
      <nav className={styles.rail} aria-label="Game menu">
        <span className={styles.railMark} aria-hidden="true" title={cg.gameName}>
          <HudIcon name="compass" />
        </span>
        <button
          type="button"
          className={styles.railBtn}
          title="Settings"
          aria-label="Settings"
          onClick={() => setSettingsOpen(true)}
        >
          <HudIcon name="settings" />
        </button>
        <button
          type="button"
          className={styles.railBtn}
          title={soundEnabled ? 'Mute sounds' : 'Unmute sounds'}
          aria-label={soundEnabled ? 'Mute sounds' : 'Unmute sounds'}
          aria-pressed={soundEnabled}
          onClick={() => setSoundEnabled(!soundEnabled)}
        >
          <HudIcon name={soundEnabled ? 'sound' : 'mute'} />
        </button>
        <button
          type="button"
          className={styles.railBtn}
          title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={toggleTheme}
        >
          <HudIcon name={isDark ? 'sun' : 'moon'} />
        </button>
        <span className={styles.railSpacer} />
        <button
          type="button"
          className={`${styles.railBtn} ${styles.railLeave}`}
          title="Leave game"
          aria-label="Leave game"
          onClick={() => setConfirmLeave(true)}
          data-testid="leave-game"
        >
          <HudIcon name="leave" />
        </button>
      </nav>

      {/* Center stage: floating turn pill over the board, action bar below */}
      <div className={styles.stage}>
        <div className={styles.stageTop}>
          <span className={styles.gameName} data-testid="game-name">
            {cg.gameName}
          </span>
          <div
            className={`${styles.turnBanner} ${isMyTurn ? styles.turnMine : ''}`}
            role="status"
            data-testid="turn-banner"
            data-current-player={cg.currentPlayerNumber}
          >
            <span
              className={styles.turnDot}
              style={{ backgroundColor: currentColor }}
              aria-hidden="true"
            />
            <span className={styles.turnPlayer}>{currentPlayerName(cg)}</span>
            <span className={styles.turnState}>{gameStateLabel(cg.gameState, cg)}</span>
          </div>
        </div>

        <div className={styles.boardWrap} data-testid="board-wrap">
          {cg.board !== null ? (
            <BoardSVG
              board={cg.board}
              pieces={cg.pieces}
              playerColors={boardColors}
              interactive={interactive}
              highlightNodes={hl.nodes}
              highlightEdges={hl.edges}
              highlightHexes={hl.hexes}
              onNodeClick={hl.onNodeClick ? (coord) => setPendingBoardAction(hl.onNodeClick!(coord)) : undefined}
              onEdgeClick={hl.onEdgeClick ? (coord) => setPendingBoardAction(hl.onEdgeClick!(coord)) : undefined}
              onHexClick={hl.onHexClick ? (coord) => setPendingBoardAction(hl.onHexClick!(coord)) : undefined}
            />
          ) : (
            <p className={styles.boardLoading} data-testid="board-loading">
              Loading board…
            </p>
          )}
        </div>

        {cg.lastResourceGains !== null && (
          <ResourceGainBurst key={cg.lastResourceGains.seq} cg={cg} event={cg.lastResourceGains} />
        )}

        {myView !== null && <TradeDock cg={cg} myView={myView} />}

        <div className={styles.actionBar}>
          {myView !== null && <MyResources view={myView} showCommodities={cg.isCKGame} />}
          {myView !== null && <span className={styles.actionDivider} aria-hidden="true" />}
          <div className={styles.actionMain}>
            <GameControls
              cg={cg}
              myView={myView}
              isMyTurn={isMyTurn}
              pendingBoardAction={pendingBoardAction}
              onConfirmBoardAction={confirmPendingBoardAction}
              onCancelBoardAction={() => setPendingBoardAction(null)}
            />
          </div>
          <DiceDisplay
            d1={cg.lastDice?.d1 ?? 0}
            d2={cg.lastDice?.d2 ?? 0}
            eventDie={cg.lastDice?.eventDie ?? 0}
            total={cg.lastDice?.total ?? null}
            rollSeq={rollSeq}
          />
        </div>
      </div>

      {/* Right sidebar: players, expansion panels, trade, dev cards, log */}
      <aside className={styles.sidebar} data-mobile-collapsed={mobilePanel === null}>
        <nav className={styles.mobileTabs} aria-label="Game panels">
          {([
            ['players', 'Players'],
            ...(myView !== null ? [['trade', 'Trade'] as const] : []),
            ...(cg.isCKGame || myView !== null ? [['cards', cg.isCKGame ? 'C&K' : 'Cards'] as const] : []),
            ['log', 'Log'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={mobilePanel === key}
              onClick={() => setMobilePanel(mobilePanel === key ? null : key)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className={styles.sideScroll}>
        <Panel title="Players" flushBody className={styles.sidePanel} data-mobile-active={mobilePanel === 'players'}>
          <ul className={styles.players} data-testid="player-panels">
            {cg.playerViews.map((view) => (
              <PlayerPanel
                key={view.playerNumber}
                view={view}
                isCurrent={view.playerNumber === cg.currentPlayerNumber}
                isMe={view.playerNumber === cg.mySeat}
                ckEnabled={cg.isCKGame}
                metropolisTracks={
                  cg.isCKGame
                    ? cg.ckMetropolisOwners
                        .map((owner, track) => (owner === view.playerNumber ? track : -1))
                        .filter((t) => t >= 0)
                    : []
                }
              />
            ))}
          </ul>
        </Panel>

        {cg.isCKGame && (
          <Panel title="Cities & Knights" className={styles.sidePanel} data-mobile-active={mobilePanel === 'cards'}>
            <CKPanel cg={cg} myView={myView} isMyTurn={isMyTurn} />
          </Panel>
        )}

        {myView !== null && (
          <Panel title="Trade" className={styles.sidePanel} data-mobile-active={mobilePanel === 'trade'}>
            <TradePanel cg={cg} myView={myView} isMyTurn={isMyTurn} />
          </Panel>
        )}

        {myView !== null && !cg.isCKGame && (
          <Panel title="Development cards" className={styles.sidePanel} data-mobile-active={mobilePanel === 'cards'}>
            <DevCardPanel cg={cg} myView={myView} isMyTurn={isMyTurn} />
          </Panel>
        )}
        </div>

        <Panel title="Game log" flushBody className={`${styles.sidePanel} ${styles.logPanel}`}
          data-mobile-active={mobilePanel === 'log'}>
          <GameLog lines={cg.gameLog} />
          <ChatInput />
        </Panel>
      </aside>

      {/* Leave-game confirmation */}
      {confirmLeave && (
        <Dialog
          open
          onClose={() => setConfirmLeave(false)}
          title="Leave game?"
          footer={
            <>
              <Button
                variant="ghost"
                onClick={() => setConfirmLeave(false)}
                data-testid="leave-cancel"
              >
                Keep playing
              </Button>
              <Button variant="danger" onClick={leaveGame} data-testid="leave-confirm">
                Leave game
              </Button>
            </>
          }
        >
          <p className={styles.prompt} data-testid="leave-confirm-dialog">
            This game is still in progress. If you leave, you give up your seat.
          </p>
        </Dialog>
      )}

      {/* Modal prompts driven by game state */}
      {myView !== null && (
        <InteractionDialogs cg={cg} myView={myView} isMyTurn={isMyTurn} />
      )}

      {/* C&K: transient barbarian-attack banner */}
      {cg.isCKGame && cg.lastBarbarianAttack !== null && (
        <CKBarbarianBanner attack={cg.lastBarbarianAttack} />
      )}

      {/* Game-over overlay */}
      {cg.gameState === GameState.OVER && <GameOverOverlay cg={cg} />}
    </div>
  );
}

/**
 * Turn-aware action controls: roll dice, build (road/settlement/city), place,
 * cancel, end turn. Buttons appear only when it's the local player's turn and
 * the current game state allows that action; a prompt describes what to do.
 */
function GameControls({
  cg,
  myView,
  isMyTurn,
  pendingBoardAction,
  onConfirmBoardAction,
  onCancelBoardAction,
}: {
  cg: CurrentGame;
  myView: PlayerView | null;
  isMyTurn: boolean;
  pendingBoardAction: PendingBoardAction | null;
  onConfirmBoardAction: (alternate?: boolean) => void;
  onCancelBoardAction: () => void;
}): JSX.Element {
  const st = cg.gameState;

  if (cg.mySeat < 0) {
    return (
      <p className={styles.prompt} data-testid="controls-prompt">
        You are observing this game.
      </p>
    );
  }
  if (!isMyTurn) {
    return (
      <p className={styles.prompt} data-testid="controls-prompt">
        Waiting for {currentPlayerName(cg)}…
      </p>
    );
  }

  // It's my turn — branch on game state.
  if (st === GameState.ROLL_OR_CARD) {
    return (
      <div className={styles.controls} data-testid="game-controls">
        <p className={styles.prompt} data-testid="controls-prompt">
          Your turn — roll to start.
        </p>
        <div className={styles.controlButtons}>
          <button
            type="button"
            className={styles.rollButton}
            onClick={rollDice}
            data-testid="roll-dice"
            aria-label="Roll dice"
          >
            <span className={styles.rollButtonDice} aria-hidden="true">
              <DieFace value={5} compact />
              <DieFace value={2} compact />
            </span>
            <span className={styles.rollButtonLabel}>Roll dice</span>
          </button>
        </div>
      </div>
    );
  }

  if (pendingBoardAction !== null) {
    return (
      <div className={styles.controls} data-testid="game-controls">
        <p className={styles.prompt} data-testid="controls-prompt">
          {pendingBoardAction.kind === 'piece' && pendingBoardAction.alternatePieceType !== undefined
            ? `Choose a road or ship at ${coordLabel(pendingBoardAction.coord)}.`
            : `Confirm ${pendingActionLabel(pendingBoardAction)}.`}
        </p>
        <div className={styles.controlButtons}>
          <Button
            variant="primary"
            size="lg"
            data-testid="confirm-board-action"
            onClick={() => onConfirmBoardAction()}
          >
            {pendingBoardAction.kind === 'piece' && pendingBoardAction.alternatePieceType !== undefined
              ? 'Place road'
              : 'Confirm'}
          </Button>
          {pendingBoardAction.kind === 'piece' && pendingBoardAction.alternatePieceType !== undefined && (
            <Button variant="secondary" size="lg" data-testid="confirm-alternate-route"
              onClick={() => onConfirmBoardAction(true)}>
              Place ship
            </Button>
          )}
          <Button
            variant="ghost"
            size="lg"
            data-testid="cancel-board-action"
            onClick={onCancelBoardAction}
          >
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  if (isInitialPlacementState(st)) {
    const placingRoad =
      st === GameState.START1B || st === GameState.START2B || st === GameState.START3B;
    const placingCKCity = st === GameState.START2A && cg.isCKGame;
    return (
      <div className={styles.controls} data-testid="game-controls">
        <p className={styles.prompt} data-testid="controls-prompt">
          {placingRoad
            ? gameSupportsShips(cg)
              ? 'Click a highlighted land edge for a road or sea edge for a ship.'
              : 'Click a highlighted edge to place your road.'
            : placingCKCity
              ? 'Click a highlighted spot to place your city.'
              : 'Click a highlighted spot to place your settlement.'}
        </p>
      </div>
    );
  }

  if (st === GameState.PLAY1) {
    const can = myView !== null;
    const showShip = gameSupportsShips(cg);
    const shipBuildAvailable = canBuildShips(cg, myView);
    return (
      <div className={styles.controls} data-testid="game-controls">
        <p className={styles.prompt} data-testid="controls-prompt">
          Build, then end your turn.
        </p>
        <div className={styles.controlButtons}>
          <button
            type="button"
            className={styles.buildBtn}
            data-testid="build-road"
            title="Build a road — 1 clay, 1 wood"
            disabled={!can || myView.roads <= 0 || !canAfford(myView, COSTS.road)}
            onClick={() => buildRequest(PieceTypeConst.ROAD)}
          >
            <img className={styles.buildIcon} alt="" src="/board-pieces/road.webp" />
            <span className={styles.buildLabel}>Road</span>
          </button>
          {showShip && (
            <button
              type="button"
              className={styles.buildBtn}
              data-testid="build-ship"
              title="Build a ship — 1 sheep, 1 wood"
              disabled={!shipBuildAvailable || myView === null || !canAfford(myView, COSTS.ship)}
              onClick={() => buildRequest(PieceTypeConst.SHIP)}
            >
              <img className={styles.buildIcon} alt="" src={pieceIcon("ship", cg.mySeat)} />
              <span className={styles.buildLabel}>Ship</span>
            </button>
          )}
          <button
            type="button"
            className={styles.buildBtn}
            data-testid="build-settlement"
            title="Build a settlement — 1 clay, 1 wood, 1 sheep, 1 wheat"
            disabled={!can || myView.settlements <= 0 || !canAfford(myView, COSTS.settlement)}
            onClick={() => buildRequest(PieceTypeConst.SETTLEMENT)}
          >
            <img className={styles.buildIcon} alt="" src={pieceIcon("settlement", cg.mySeat)} />
            <span className={styles.buildLabel}>Settle</span>
          </button>
          <button
            type="button"
            className={styles.buildBtn}
            data-testid="build-city"
            title="Build a city — 3 ore, 2 wheat"
            disabled={!can || myView.cities <= 0 || !canAfford(myView, COSTS.city)}
            onClick={() => buildRequest(PieceTypeConst.CITY)}
          >
            <img className={styles.buildIcon} alt="" src={pieceIcon("city", cg.mySeat)} />
            <span className={styles.buildLabel}>City</span>
          </button>
          {canRequestUndo(cg, isMyTurn) && (
            <Button variant="ghost" size="lg" onClick={undoLastBuild} data-testid="undo-build">
              Undo
            </Button>
          )}
          <Button variant="primary" size="lg" onClick={endTurn} data-testid="end-turn">
            End turn
          </Button>
        </div>
      </div>
    );
  }

  if (st === GameState.PLACING_FREE_ROAD1 || st === GameState.PLACING_FREE_ROAD2) {
    return (
      <div className={styles.controls} data-testid="game-controls">
        <p className={styles.prompt} data-testid="controls-prompt">
          {gameSupportsShips(cg)
            ? 'Click a highlighted edge to place a free road or ship.'
            : 'Click a highlighted edge to place a free road.'}
        </p>
      </div>
    );
  }

  if (st === GameState.WAITING_FOR_DISCARDS) {
    return (
      <div className={styles.controls} data-testid="game-controls">
        <p className={styles.prompt} data-testid="controls-prompt">
          Resolve required discards before play continues.
        </p>
      </div>
    );
  }

  if (st === GameState.WAITING_FOR_ROBBER_OR_PIRATE) {
    return (
      <div className={styles.controls} data-testid="game-controls">
        <p className={styles.prompt} data-testid="controls-prompt">
          Choose whether to move the robber or the pirate.
        </p>
      </div>
    );
  }

  if (st === GameState.PLACING_ROBBER || st === GameState.PLACING_PIRATE) {
    return (
      <div className={styles.controls} data-testid="game-controls">
        <p className={styles.prompt} data-testid="controls-prompt">
          {st === GameState.PLACING_ROBBER
            ? 'Click a highlighted land hex to move the robber.'
            : 'Click a highlighted sea hex to move the pirate.'}
        </p>
      </div>
    );
  }

  if (
    st === GameState.WAITING_FOR_ROB_CHOOSE_PLAYER ||
    st === GameState.WAITING_FOR_ROB_CLOTH_OR_RESOURCE
  ) {
    return (
      <div className={styles.controls} data-testid="game-controls">
        <p className={styles.prompt} data-testid="controls-prompt">
          Choose what to rob before play continues.
        </p>
      </div>
    );
  }

  // A PLACING_* state reached via a build request: prompt + cancel.
  if (
    st === GameState.PLACING_ROAD ||
    st === GameState.PLACING_SETTLEMENT ||
    st === GameState.PLACING_CITY ||
    st === GameState.PLACING_SHIP
  ) {
    const pieceType =
      st === GameState.PLACING_ROAD
        ? PieceTypeConst.ROAD
        : st === GameState.PLACING_SETTLEMENT
          ? PieceTypeConst.SETTLEMENT
          : st === GameState.PLACING_CITY
            ? PieceTypeConst.CITY
            : PieceTypeConst.SHIP;
    const prompt =
      st === GameState.PLACING_ROAD
        ? 'Click a highlighted land edge to place your road.'
        : st === GameState.PLACING_SHIP
          ? 'Click a highlighted sea edge to place your ship.'
          : st === GameState.PLACING_SETTLEMENT
            ? 'Click a highlighted spot to place your settlement.'
            : 'Click one of your settlements to upgrade it to a city.';
    return (
      <div className={styles.controls} data-testid="game-controls">
        <p className={styles.prompt} data-testid="controls-prompt">
          {prompt}
        </p>
        <div className={styles.controlButtons}>
          <Button
            size="sm"
            variant="ghost"
            data-testid="cancel-build"
            onClick={() => cancelBuild(pieceType)}
          >
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.controls} data-testid="game-controls">
      <p className={styles.prompt} data-testid="controls-prompt">
        {gameStateLabel(st)}
      </p>
      <div className={styles.controlButtons}>
        <Button variant="ghost" size="sm" onClick={endTurn} data-testid="end-turn">
          End turn
        </Button>
      </div>
    </div>
  );
}

const DIE_PIP_POSITIONS: Readonly<Record<number, readonly number[]>> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

/** Split a total-only dice result into stable display faces. */
function displayDiceFaces(d1: number, d2: number, total: number | null): [number, number] | null {
  if (total === null || total < 2) {
    return null; // <--- Early return: no visible dice total ---
  }
  if (d1 >= 1 && d1 <= 6 && d2 >= 1 && d2 <= 6 && d1 + d2 === total) {
    return [d1, d2];
  }

  const clamped = Math.min(12, Math.max(2, total));
  let first = Math.floor(clamped / 2);
  let second = clamped - first;
  if (second > 6) {
    second = 6;
    first = clamped - second;
  }
  if (first < 1) {
    first = 1;
    second = clamped - first;
  }
  return [first, second];
}

function eventDieCaption(eventDie: number): string {
  if (eventDie >= 1 && eventDie <= 3) return 'Barbarians';
  if (eventDie === 4) return 'Trade';
  if (eventDie === 5) return 'Politics';
  if (eventDie === 6) return 'Science';
  return '';
}

/** A physical die face built from CSS pips. */
function DieFace({
  value,
  compact = false,
  animated = false,
  delay = '0ms',
  tone,
  title,
}: {
  value: number;
  compact?: boolean;
  animated?: boolean;
  delay?: string;
  tone?: 'red' | 'yellow' | 'event';
  title?: string;
}): JSX.Element {
  const active = new Set(DIE_PIP_POSITIONS[value] ?? []);
  const spin = 'var(--dice-roll-spin, 520ms cubic-bezier(0.2, 0.8, 0.3, 1))';
  const dieClasses = [
    styles.die,
    compact ? styles.dieCompact : '',
    tone === 'red' ? styles.dieRed : '',
    tone === 'yellow' ? styles.dieYellow : '',
    tone === 'event' ? styles.dieEvent : '',
    animated ? 'jsboard-die-animated' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <span
      className={dieClasses}
      style={
        animated
          ? { animation: `jsboard-die-tumble ${spin} both`, animationDelay: delay }
          : undefined
      }
      title={title}
      aria-label={`Die showing ${value}`}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <span
          key={i}
          className={`${styles.diePip}${active.has(i) ? ` ${styles.diePipActive}` : ''}`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

/**
 * Two dice faces + total, or a placeholder before the first roll. On each new
 * roll the whole face group remounts (keyed by `rollSeq`) and replays a short
 * tumble animation; the keyframes (`jsboard-dice-roll` / `jsboard-die-tumble`)
 * and their reduced-motion / low-quality gating live in theme/tokens.css. The
 * `--dice-roll-spin` token supplies the duration so low-quality mode zeroes it.
 */
function DiceDisplay({
  d1,
  d2,
  eventDie,
  total,
  rollSeq = 0,
}: {
  d1: number;
  d2: number;
  eventDie: number;
  total: number | null;
  rollSeq?: number;
}): JSX.Element {
  const spin = 'var(--dice-roll-spin, 520ms cubic-bezier(0.2, 0.8, 0.3, 1))';
  const faces = displayDiceFaces(d1, d2, total);
  const showEventDie = eventDie >= 1 && eventDie <= 6;
  const eventLabel = eventDieCaption(eventDie);
  return (
    <div
      className={styles.dice}
      data-testid="dice-display"
      data-total={total ?? ''}
      data-event-die={showEventDie ? eventDie : ''}
      data-roll-seq={rollSeq}
    >
      <span className={styles.diceLabel}>{faces === null ? 'Dice' : 'Last roll'}</span>
      {faces === null ? (
        <span className={styles.diceEmpty}>No roll yet</span>
      ) : (
        <span
          // Remount on each roll so the animation replays.
          key={rollSeq}
          className={`${styles.diceResult} jsboard-dice-animated`}
          style={{ animation: `jsboard-dice-roll ${spin} both` }}
        >
          <span className={styles.diceFaces} aria-label={`Dice total ${total}`}>
            <span className={styles.dieStack}>
              <DieFace value={faces[0]} tone="red" animated title="Red die: progress-card reference" />
              <span className={styles.dieCaption}>Red ref</span>
            </span>
            <span className={styles.dieStack}>
              <DieFace value={faces[1]} tone="yellow" animated delay="60ms" title="Yellow die" />
              <span className={styles.dieCaption}>Yellow</span>
            </span>
            {showEventDie && (
              <span className={styles.dieStack}>
                <DieFace value={eventDie} tone="event" animated delay="120ms" title={`Event die: ${eventLabel}`} />
                <span className={styles.dieCaption}>{eventLabel}</span>
              </span>
            )}
          </span>
          <span className={styles.diceTotalWrap}>
            <span className={styles.diceTotalLabel}>Total</span>
            <span className={styles.diceTotal} data-testid="dice-total">
              {total}
            </span>
          </span>
        </span>
      )}
    </div>
  );
}

/** Format a {@link ResourceTally} like "1 ore, 2 wood" / "nothing". */
function describeTally(t: ResourceTally): string {
  const parts: string[] = [];
  for (const r of RESOURCE_PICK) {
    const n = t[r.type] ?? 0;
    if (n > 0) {
      parts.push(`${n} ${r.label.toLowerCase()}`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'nothing';
}

/** Seat label for the trade UI (name when seated, else "Seat N"). */
function seatName(cg: CurrentGame, pn: number): string {
  const v = cg.playerViews[pn];
  return v != null && v.seated && v.name !== '' ? v.name : `Seat ${pn + 1}`;
}

/** Resource rows with positive counts, in canonical display order. */
function resourceItems(t: ResourceTally): Array<{ type: ResourceValue; key: string; label: string; count: number }> {
  const out: Array<{ type: ResourceValue; key: string; label: string; count: number }> = [];
  for (const r of RESOURCE_PICK) {
    const count = t[r.type] ?? 0;
    if (count > 0) {
      out.push({ ...r, count });
    }
  }
  return out;
}

/** Convert a protocol ResourceSet to a display tally. */
function resourceSetToTally(rs: ResourceSet): ResourceTally {
  return {
    [Resource.CLAY]: rs.clay,
    [Resource.ORE]: rs.ore,
    [Resource.SHEEP]: rs.sheep,
    [Resource.WHEAT]: rs.wheat,
    [Resource.WOOD]: rs.wood,
  };
}

/** Resource counts missing from a player's hand to pay a tally. */
function missingTally(view: PlayerView, tally: ResourceTally): ResourceTally {
  const missing: ResourceTally = {};
  for (const r of RESOURCE_PICK) {
    const need = tally[r.type] ?? 0;
    const have = resourceCount(view, r.type);
    if (need > have) {
      missing[r.type] = need - have;
    }
  }
  return missing;
}

/** Best single resource to offer for a quick ask: the largest count not equal to the wanted resource. */
function bestQuickGive(view: PlayerView, want: ResourceValue): ResourceValue | null {
  let best: ResourceValue | null = null;
  let bestCount = 0;
  for (const r of RESOURCE_PICK) {
    const count = resourceCount(view, r.type);
    if (r.type !== want && count > bestCount) {
      best = r.type;
      bestCount = count;
    }
  }
  return bestCount > 0 ? best : null;
}

/** Clear explanation for whether the local player can accept an incoming offer. */
function acceptOfferStatus(view: PlayerView, offer: NonNullable<CurrentGame['offers'][number]>): string {
  const required = offerToTally(offer.get);
  const missing = missingTally(view, required);
  if (tallyTotal(missing) === 0) {
    return 'You can accept this trade.';
  }
  return `Missing ${describeTally(missing)}.`;
}

/** Convert dice-production resource pairs to a display tally. */
function diceResourcesToTally(resources: DiceGainEvent['players'][number]['resources']): ResourceTally {
  const tally: ResourceTally = {};
  for (const gain of resources) {
    tally[gain.type] = (tally[gain.type] ?? 0) + gain.amount;
  }
  return tally;
}

/** Compact resource chip row used in trade cards and roll production feedback. */
function ResourceChips({
  tally,
  animated = false,
}: {
  tally: ResourceTally;
  animated?: boolean;
}): JSX.Element {
  const items = resourceItems(tally);
  if (items.length === 0) {
    return <span className={styles.resourceEmpty}>nothing</span>;
  }
  return (
    <span className={styles.resourceChips}>
      {items.map((item, index) => (
        <span
          key={item.type}
          className={`${styles.resourceChip}${animated ? ` ${styles.gainChip}` : ''}`}
          title={item.key}
          aria-label={`${item.count} ${item.key}`}
          data-resource={item.key}
          style={animated ? { animationDelay: `${index * 70}ms` } : undefined}
        >
          <span aria-hidden="true"><GoodsIcon name={item.key} /></span>
          <strong>{item.count}</strong>
        </span>
      ))}
    </span>
  );
}

/** Recent dice-production callout: who gained what from the roll. */
function ResourceGainBurst({ cg, event }: { cg: CurrentGame; event: DiceGainEvent }): JSX.Element | null {
  const gainers = event.players.filter((p) => p.resources.length > 0);
  if (gainers.length === 0) {
    return (
      <div className={styles.gainBurst} data-testid="resource-gain-burst" role="status">
        <span className={styles.gainTitle}>No production</span>
      </div>
    );
  }
  return (
    <div
      key={event.seq}
      className={styles.gainBurst}
      data-testid="resource-gain-burst"
      role="status"
      aria-live="polite"
    >
      <span className={styles.gainTitle}>Production</span>
      <div className={styles.gainRows}>
        {gainers.map((player) => {
          const isMe = player.playerNumber === cg.mySeat;
          return (
            <div
              key={player.playerNumber}
              className={`${styles.gainRow}${isMe ? ` ${styles.gainMine}` : ''}`}
              data-testid={`resource-gain-${player.playerNumber}`}
            >
              <span
                className={styles.swatch}
                style={{ backgroundColor: cg.playerViews[player.playerNumber]?.color ?? '#999' }}
                aria-hidden="true"
              />
              <span className={styles.gainName}>
                {isMe ? 'You' : seatName(cg, player.playerNumber)}
              </span>
              <ResourceChips tally={diceResourcesToTally(player.resources)} animated />
              <span className={styles.gainTotal}>{player.total} total</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Floating actionable trade notification, placed above the local hand/action bar. */
function TradeDock({ cg, myView }: { cg: CurrentGame; myView: PlayerView }): JSX.Element | null {
  const incoming = cg.offers
    .map((offer, pn) => ({ offer, pn }))
    .filter(
      (o): o is { offer: NonNullable<CurrentGame['offers'][number]>; pn: number } =>
        o.offer !== null && o.pn !== cg.mySeat && (o.offer.to[cg.mySeat] ?? false),
    );
  if (incoming.length === 0) {
    return null; // <--- Early return: no actionable offer to elevate ---
  }
  const { offer, pn } = incoming[incoming.length - 1];
  const canAccept = canPayTally(myView, offerToTally(offer.get));
  const color = cg.playerViews[pn]?.color ?? '#999';
  return (
    <div
      className={styles.tradeDock}
      data-testid="trade-dock"
      style={{ ['--offer-swatch' as string]: color }}
      role="status"
      aria-live="polite"
    >
      <span className={styles.swatch} style={{ backgroundColor: color }} aria-hidden="true" />
      <span className={styles.tradeDockCopy}>
        <strong>{seatName(cg, pn)} wants to trade</strong>
        <span>
          Gives <ResourceChips tally={offerToTally(offer.give)} /> for <ResourceChips tally={offerToTally(offer.get)} />
        </span>
        <em>{acceptOfferStatus(myView, offer)}</em>
      </span>
      <span className={styles.tradeDockActions}>
        <Button
          size="sm"
          variant="primary"
          data-testid={`dock-accept-offer-${pn}`}
          disabled={!canAccept}
          onClick={() => acceptOffer(pn)}
        >
          Accept
        </Button>
        <Button
          size="sm"
          variant="ghost"
          data-testid={`dock-reject-offer-${pn}`}
          onClick={rejectOffer}
        >
          Decline
        </Button>
      </span>
    </div>
  );
}

/**
 * The trade panel: bank/port trade (give a resource at some ratio for another),
 * propose a player trade (give/get one resource each), and a list of incoming
 * offers with Accept/Reject buttons.
 */
function TradePanel({
  cg,
  myView,
  isMyTurn,
}: {
  cg: CurrentGame;
  myView: PlayerView;
  isMyTurn: boolean;
}): JSX.Element {
  const [bankGive, setBankGive] = useState<ResourceValue>(Resource.CLAY);
  const [bankGet, setBankGet] = useState<ResourceValue>(Resource.ORE);
  const [bankRatio, setBankRatio] = useState<number>(0);
  const [offerGive, setOfferGive] = useState<ResourceTally>({ [Resource.CLAY]: 1 });
  const [offerGet, setOfferGet] = useState<ResourceTally>({ [Resource.ORE]: 1 });
  const [offerTargets, setOfferTargets] = useState<number[]>([]);
  const [tradeMode, setTradeMode] = useState<'players' | 'bank'>('players');

  // Trades are only allowed during the current player's PLAY1 phase.
  const canTrade = isMyTurn && cg.gameState === GameState.PLAY1;
  const bankOptions = maritimeOptions(cg, bankGive);
  const bankOptionKey = bankOptions.map((opt) => opt.ratio).join(',');
  const selectedBankOption = bankOptions.find((opt) => opt.ratio === bankRatio) ?? bankOptions[0];
  const selectedBankRatio = selectedBankOption.ratio;
  const bankAvailable = resourceCount(myView, bankGive);
  const opponentSeats = cg.playerViews.filter((v) => v.seated && v.playerNumber !== cg.mySeat);
  const opponentKey = opponentSeats.map((v) => v.playerNumber).join(',');
  const offerGiveTotal = tallyTotal(offerGive);
  const offerGetTotal = tallyTotal(offerGet);
  const canMakeOffer =
    canTrade &&
    offerGiveTotal > 0 &&
    offerGetTotal > 0 &&
    offerTargets.length > 0 &&
    canPayTally(myView, offerGive);
  const bankCanSubmit = canTrade && bankGive !== bankGet && bankAvailable >= selectedBankRatio;
  const bankDisabledReason = !canTrade
    ? 'Bank trades are available on your turn after rolling.'
    : bankGive === bankGet
      ? 'Choose two different resources.'
      : bankAvailable < selectedBankRatio
        ? `Need ${selectedBankRatio} ${resourceInfo(bankGive).label}; you have ${bankAvailable}.`
        : `Ready: pay ${selectedBankRatio}, receive 1.`;
  const liveOffers = cg.offers
    .map((offer, pn) => ({ offer, pn }))
    .filter(
      (o): o is { offer: NonNullable<CurrentGame['offers'][number]>; pn: number } =>
        o.offer !== null,
    );
  const incomingOffers = liveOffers.filter(({ offer, pn }) => pn !== cg.mySeat && (offer.to[cg.mySeat] ?? false));
  const myOffer = cg.mySeat >= 0 ? cg.offers[cg.mySeat] : null;
  const lastTradeEvent = cg.tradeActivity[cg.tradeActivity.length - 1] ?? null;

  useEffect(() => {
    if (!bankOptions.some((opt) => opt.ratio === bankRatio)) {
      setBankRatio(bankOptions[0].ratio);
    }
  }, [bankOptionKey, bankRatio]);

  useEffect(() => {
    setOfferTargets((prev) => {
      const allowed = new Set(opponentSeats.map((v) => v.playerNumber));
      const kept = prev.filter((pn) => allowed.has(pn));
      if (kept.length > 0) {
        return sameNumbers(kept, prev) ? prev : kept;
      }
      const defaults = opponentSeats.map((v) => v.playerNumber);
      return sameNumbers(defaults, prev) ? prev : defaults;
    });
  }, [opponentKey]);

  const toggleTarget = (pn: number): void => {
    setOfferTargets((prev) => (prev.indexOf(pn) === -1 ? [...prev, pn] : prev.filter((p) => p !== pn)));
  };

  const quickAsk = (want: ResourceValue): void => {
    const give = bestQuickGive(myView, want);
    setOfferGet({ [want]: 1 });
    setOfferGive(give === null ? {} : { [give]: 1 });
    setTradeMode('players');
  };

  const counterOffer = (pn: number, offer: NonNullable<CurrentGame['offers'][number]>): void => {
    setOfferTargets([pn]);
    setOfferGive(offerToTally(offer.get));
    setOfferGet(offerToTally(offer.give));
    setTradeMode('players');
  };

  return (
    <div className={styles.section} data-testid="trade-panel">
      <div className={styles.tradeDeskHeader}>
        <span>
          <strong>Deal desk</strong>
          <em>
            {incomingOffers.length > 0
              ? `${incomingOffers.length} offer${incomingOffers.length === 1 ? '' : 's'} need your answer`
              : lastTradeEvent !== null
                ? 'Recent table activity below'
                : canTrade
                  ? 'Make a deal or use the bank'
                  : 'Trades open after your roll'}
          </em>
        </span>
        {myOffer !== null && (
          <Button size="sm" variant="ghost" data-testid="offer-cancel" onClick={clearOffer}>
            Cancel offer
          </Button>
        )}
      </div>

      <div className={styles.tradeTabs} role="tablist" aria-label="Trade modes">
        <button
          type="button"
          role="tab"
          aria-selected={tradeMode === 'players'}
          className={`${styles.tradeTab}${tradeMode === 'players' ? ` ${styles.tradeTabActive}` : ''}`}
          data-testid="trade-tab-players"
          onClick={() => setTradeMode('players')}
        >
          Players
          {incomingOffers.length > 0 && <strong>{incomingOffers.length}</strong>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tradeMode === 'bank'}
          className={`${styles.tradeTab}${tradeMode === 'bank' ? ` ${styles.tradeTabActive}` : ''}`}
          data-testid="trade-tab-bank"
          onClick={() => setTradeMode('bank')}
        >
          Bank
        </button>
      </div>

      {/* Bank / port trade */}
      <div className={`${styles.section} ${styles.tradeModePanel}`} hidden={tradeMode !== 'bank'}>
        <div className={styles.sectionTitleRow}>
          <p className={styles.sectionTitle}>Bank / port trade</p>
          <span className={styles.tradeBadge} data-testid="owned-ports">
            {maritimeSummary(cg)}
          </span>
        </div>
        <div className={styles.tradeCard}>
          <div className={styles.tradeRow}>
            <label className={styles.tradeField}>
              <span className={styles.pickerLabel}>Give</span>
              <select
                className={styles.select}
                data-testid="bank-trade-give"
                aria-label="Give resource"
                value={bankGive}
                onChange={(e) => {
                  setBankGive(Number(e.target.value) as ResourceValue);
                  setBankRatio(0);
                }}
              >
                {RESOURCE_PICK.map((r) => (
                  <option key={r.type} value={r.type}>
                    {r.label} ({resourceCount(myView, r.type)})
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.tradeField}>
              <span className={styles.pickerLabel}>Rate</span>
              <select
                className={styles.select}
                data-testid="bank-trade-ratio"
                aria-label="Trade ratio"
                value={selectedBankRatio}
                onChange={(e) => setBankRatio(Number(e.target.value))}
              >
                {bankOptions.map((opt) => (
                  <option key={opt.ratio} value={opt.ratio}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <span className={styles.tradeArrow} aria-hidden="true">
              →
            </span>
            <label className={styles.tradeField}>
              <span className={styles.pickerLabel}>Get</span>
              <select
                className={styles.select}
                data-testid="bank-trade-get"
                aria-label="Get resource"
                value={bankGet}
                onChange={(e) => setBankGet(Number(e.target.value) as ResourceValue)}
              >
                {RESOURCE_PICK.map((r) => (
                  <option key={r.type} value={r.type}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <Button
              size="sm"
              variant="secondary"
              data-testid="bank-trade-submit"
              disabled={!bankCanSubmit}
              onClick={() => bankTrade({ [bankGive]: selectedBankRatio }, { [bankGet]: 1 })}
            >
              Trade
            </Button>
          </div>
          <p className={styles.tradeHint} data-testid="bank-trade-rule">
            {selectedBankOption.detail} Pay {selectedBankRatio} {resourceInfo(bankGive).label.toLowerCase()} for 1{' '}
            {resourceInfo(bankGet).label.toLowerCase()}.
          </p>
          <p
            className={`${styles.tradeHint} ${bankCanSubmit ? styles.tradeReady : styles.tradeBlocked}`}
            data-testid="bank-trade-status"
          >
            {bankDisabledReason}
          </p>
        </div>
      </div>

      <div className={styles.tradeModePanel} hidden={tradeMode !== 'players'}>
        {/* Live offers */}
        {liveOffers.length > 0 && (
          <div className={styles.section}>
            <p className={styles.sectionTitle}>On the table</p>
            <div className={styles.offers}>
              {liveOffers.map(({ offer, pn }) => (
                <LiveOfferCard
                  key={pn}
                  cg={cg}
                  pn={pn}
                  offer={offer}
                  onCounter={counterOffer}
                />
              ))}
            </div>
          </div>
        )}

        {cg.tradeActivity.length > 0 && (
          <div className={styles.section}>
            <p className={styles.sectionTitle}>Recent trade activity</p>
            <TradeActivityList cg={cg} activity={cg.tradeActivity} />
          </div>
        )}

        {/* Propose a player trade */}
        <div className={styles.section}>
        <p className={styles.sectionTitle}>Propose a trade</p>
        <div className={styles.quickAsks} data-testid="quick-asks">
          {RESOURCE_PICK.map((r) => (
            <button
              key={r.type}
              type="button"
              className={styles.quickAskButton}
              data-resource={r.key}
              data-testid={`quick-ask-${r.key}`}
              onClick={() => quickAsk(r.type)}
            >
              <span aria-hidden="true"><GoodsIcon name={r.key} /></span>
              Need {r.label}
            </button>
          ))}
        </div>
        <div className={styles.tradeBuilder}>
          <div className={styles.tradeHalf} data-testid="offer-give">
            <span className={styles.tradeSubhead}>You give</span>
            <ResourceStepperGrid tally={offerGive} onChange={setOfferGive} maxOf={(type) => resourceCount(myView, type)} />
          </div>
          <div className={styles.tradeHalf} data-testid="offer-get">
            <span className={styles.tradeSubhead}>You want</span>
            <ResourceStepperGrid tally={offerGet} onChange={setOfferGet} maxOf={() => 19} />
          </div>
          <div className={styles.tradeTargets} data-testid="offer-targets">
            <span className={styles.tradeSubhead}>Offer to</span>
            <div className={styles.targetButtons}>
              {opponentSeats.map((v) => (
                <button
                  key={v.playerNumber}
                  type="button"
                  className={`${styles.targetButton}${offerTargets.indexOf(v.playerNumber) !== -1 ? ` ${styles.targetButtonActive}` : ''}`}
                  aria-pressed={offerTargets.indexOf(v.playerNumber) !== -1}
                  onClick={() => toggleTarget(v.playerNumber)}
                >
                  <span className={styles.swatch} style={{ backgroundColor: v.color }} aria-hidden="true" />
                  {v.name}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.tradeOfferFooter}>
            <span className={styles.tradeHint}>
              Offering {describeTally(offerGive)} for {describeTally(offerGet)}.
            </span>
            <Button
              size="sm"
              variant="secondary"
              data-testid="offer-propose"
              disabled={!canMakeOffer}
              onClick={() => {
                const targetSet = new Set(offerTargets);
                const to = cg.playerViews.map((v, pn) => pn !== cg.mySeat && v.seated && targetSet.has(pn));
                makeOffer(offerGive, offerGet, to);
              }}
            >
              Offer
            </Button>
          </div>
        </div>
        {cg.offers[cg.mySeat] != null && (
          <div className={styles.tradeRow}>
            <span className={styles.pickerLabel} data-testid="my-offer">
              Offering {describeTally(offerToTally(cg.offers[cg.mySeat]!.give))} for{' '}
              {describeTally(offerToTally(cg.offers[cg.mySeat]!.get))}
            </span>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}

/** Convert a protocol ResourceSet to a {@link ResourceTally} for display. */
function offerToTally(rs: {
  clay: number;
  ore: number;
  sheep: number;
  wheat: number;
  wood: number;
}): ResourceTally {
  return resourceSetToTally({ ...rs, unknown: 0 });
}

/** One live offer card; actionable only when addressed to the local player. */
function LiveOfferCard({
  cg,
  pn,
  offer,
  onCounter,
}: {
  cg: CurrentGame;
  pn: number;
  offer: NonNullable<CurrentGame['offers'][number]>;
  onCounter?: (pn: number, offer: NonNullable<CurrentGame['offers'][number]>) => void;
}): JSX.Element {
  const color = cg.playerViews[pn]?.color ?? '#999';
  const isMine = pn === cg.mySeat;
  const actionable = !isMine && (offer.to[cg.mySeat] ?? false);
  const rejected = actionable && cg.offerResponses[cg.mySeat] === 'reject';
  const myView = cg.mySeat >= 0 ? cg.playerViews[cg.mySeat] : null;
  const canAccept = myView !== null && canPayTally(myView, offerToTally(offer.get));
  const testId = actionable ? `offer-${pn}` : `live-offer-${pn}`;
  return (
    <div
      className={`${styles.offer}${actionable ? ` ${styles.offerActionable}` : ''}`}
      data-testid={testId}
      style={{ ['--offer-swatch' as string]: color }}
    >
      <div className={styles.offerHead}>
        <span
          className={styles.swatch}
          style={{ backgroundColor: color }}
          aria-hidden="true"
        />
        <strong>{isMine ? 'You' : seatName(cg, pn)}</strong>
        <span>{isMine ? 'are offering' : actionable ? 'offers you a trade' : 'is offering a trade'}</span>
      </div>
      <div className={styles.offerTerms} data-testid={`offer-terms-${pn}`}>
        <span className={styles.termsSide}>
          <span className={styles.termsLabel}>{isMine ? 'You give' : 'Gives'}</span>
          <ResourceChips tally={offerToTally(offer.give)} />
        </span>
        <span className={styles.tradeArrow} aria-hidden="true">
          →
        </span>
        <span className={styles.termsSide}>
          <span className={styles.termsLabel}>{isMine ? 'You want' : 'Wants'}</span>
          <ResourceChips tally={offerToTally(offer.get)} />
        </span>
      </div>
      <OfferTargetStatuses cg={cg} offer={offer} />
      {actionable && (
        <span
          className={`${styles.offerAcceptStatus}${canAccept ? ` ${styles.tradeReady}` : ` ${styles.tradeBlocked}`}`}
          data-testid={`offer-status-${pn}`}
        >
          {myView !== null ? acceptOfferStatus(myView, offer) : 'Not seated.'}
        </span>
      )}
      {actionable && (
        <div className={styles.offerActions}>
          <Button
            size="sm"
            variant="primary"
            data-testid={`accept-offer-${pn}`}
            disabled={!canAccept}
            onClick={() => acceptOffer(pn)}
          >
            Accept
          </Button>
          <Button
            size="sm"
            variant="ghost"
            data-testid={`reject-offer-${pn}`}
            onClick={rejectOffer}
          >
            Decline
          </Button>
          {onCounter !== undefined && (
            <Button
              size="sm"
              variant="secondary"
              data-testid={`counter-offer-${pn}`}
              onClick={() => onCounter(pn, offer)}
            >
              Counter
            </Button>
          )}
        </div>
      )}
      {rejected && <span className={styles.offerRejected}>You rejected an offer.</span>}
    </div>
  );
}

/** Render target response pills for one offer. */
function OfferTargetStatuses({
  cg,
  offer,
}: {
  cg: CurrentGame;
  offer: NonNullable<CurrentGame['offers'][number]>;
}): JSX.Element {
  const targets = offer.to
    .map((flag, pn) => (flag ? pn : -1))
    .filter((pn) => pn >= 0 && pn < cg.playerViews.length);
  if (targets.length === 0) {
    return <span className={styles.tradeHint}>No active targets.</span>;
  }
  return (
    <div className={styles.offerTargetsStatus}>
      {targets.map((pn) => {
        const response = cg.offerResponses[pn];
        const label = response === 'reject' ? 'declined' : response === 'accept' ? 'accepted' : 'waiting';
        return (
          <span
            key={pn}
            className={styles.offerTargetPill}
            data-response={label}
            data-testid={`offer-target-${offer.from}-${pn}`}
          >
            <span
              className={styles.swatch}
              style={{ backgroundColor: cg.playerViews[pn]?.color ?? '#999' }}
              aria-hidden="true"
            />
            {pn === cg.mySeat ? 'You' : seatName(cg, pn)}
            <strong>{label}</strong>
          </span>
        );
      })}
    </div>
  );
}

/** Recent structured trade events, newest first. */
function TradeActivityList({
  cg,
  activity,
}: {
  cg: CurrentGame;
  activity: readonly TradeActivity[];
}): JSX.Element {
  return (
    <div className={styles.tradeActivity} data-testid="trade-activity" aria-live="polite">
      {[...activity].reverse().map((event) => (
        <TradeActivityItem key={event.seq} cg={cg} event={event} />
      ))}
    </div>
  );
}

/** One event in the recent trade timeline. */
function TradeActivityItem({ cg, event }: { cg: CurrentGame; event: TradeActivity }): JSX.Element {
  const actor = event.from ?? event.responder ?? event.offering ?? -1;
  const color = actor >= 0 ? cg.playerViews[actor]?.color ?? '#999' : '#999';
  const terms =
    event.give !== undefined && event.get !== undefined ? (
      <span className={styles.activityTerms}>
        <ResourceChips tally={resourceSetToTally(event.give)} />
        <span className={styles.tradeArrow} aria-hidden="true">
          →
        </span>
        <ResourceChips tally={resourceSetToTally(event.get)} />
      </span>
    ) : null;

  let title: string;
  let detail = '';
  switch (event.kind) {
    case 'offer':
      title = `${seatName(cg, event.from ?? -1)} offered a trade`;
      detail = targetNames(cg, event.to ?? []);
      break;
    case 'reject':
      title = `${seatName(cg, event.responder ?? -1)} declined`;
      detail = `${seatName(cg, event.offering ?? cg.mySeat)}'s offer`;
      break;
    case 'accept':
      title = `${seatName(cg, event.responder ?? -1)} accepted`;
      detail = `${seatName(cg, event.offering ?? -1)}'s offer`;
      break;
    case 'bank':
      title = `${seatName(cg, event.from ?? -1)} traded with the bank`;
      detail = 'Bank / port trade';
      break;
    case 'clear':
      title = `${seatName(cg, event.from ?? -1)} cleared an offer`;
      detail = 'No longer live';
      break;
    default:
      title = 'Trade update';
      break;
  }

  return (
    <div className={styles.tradeActivityItem} data-kind={event.kind} data-testid={`trade-activity-${event.seq}`}>
      <span className={styles.swatch} style={{ backgroundColor: color }} aria-hidden="true" />
      <span className={styles.activityCopy}>
        <strong>{title}</strong>
        {detail !== '' && <span>{detail}</span>}
        {terms}
      </span>
    </div>
  );
}

/** Human-readable offer target list. */
function targetNames(cg: CurrentGame, targets: readonly boolean[]): string {
  const names = targets
    .map((flag, pn) => (flag ? (pn === cg.mySeat ? 'you' : seatName(cg, pn)) : ''))
    .filter((name) => name !== '');
  return names.length > 0 ? `To ${names.join(', ')}` : '';
}

/** Dev-card cost: 1 ore + 1 sheep + 1 wheat. */
const DEV_CARD_COST = { ore: 1, sheep: 1, wheat: 1 } as const;

/** A playable dev card type and its remaining count in the inventory. */
interface PlayableCard {
  cardType: DevCardTypeValue;
  count: number;
  newCount: number;
}

/** Collect the local player's known playable dev cards (Knight/Roads/Disc/Mono). */
function playableCards(inv: DevCardInventory): PlayableCard[] {
  const types: DevCardTypeValue[] = [
    DevCardType.KNIGHT,
    DevCardType.ROADS,
    DevCardType.DISC,
    DevCardType.MONO,
  ];
  const out: PlayableCard[] = [];
  for (const t of types) {
    const count = inv.playable[t] ?? 0;
    const newCount = inv.newCards[t] ?? 0;
    if (count > 0 || newCount > 0) {
      out.push({ cardType: t, count, newCount });
    }
  }
  return out;
}

/** data-testid suffix for each playable card type's Play button. */
const PLAY_TESTID: Record<number, string> = {
  [DevCardType.KNIGHT]: 'play-knight',
  [DevCardType.ROADS]: 'play-roadbuilding',
  [DevCardType.MONO]: 'play-monopoly',
  [DevCardType.DISC]: 'play-yop',
};

/** Send the right play request for a card type. */
function playCard(cardType: number): void {
  switch (cardType) {
    case DevCardType.KNIGHT:
      playKnight();
      break;
    case DevCardType.ROADS:
      playRoadBuilding();
      break;
    case DevCardType.MONO:
      playMonopoly();
      break;
    case DevCardType.DISC:
      playYearOfPlenty();
      break;
    default:
      break;
  }
}

/**
 * The development-card panel: a Buy button (enabled in PLAY1 when affordable +
 * cards remain) and the local player's inventory with Play buttons. VP cards
 * are listed but have no Play action.
 */
function DevCardPanel({
  cg,
  myView,
  isMyTurn,
}: {
  cg: CurrentGame;
  myView: PlayerView;
  isMyTurn: boolean;
}): JSX.Element {
  const inv = cg.myInventory;
  const playable = playableCards(inv);
  const vpEntries = Object.entries(inv.vpCards).filter(([, n]) => n > 0);

  // Can buy: my turn, in PLAY1, cards remain in the deck, and affordable.
  const canBuy =
    isMyTurn &&
    cg.gameState === GameState.PLAY1 &&
    cg.deckDevCardCount > 0 &&
    canAfford(myView, DEV_CARD_COST);

  // Can play a card: my turn, either ROLL_OR_CARD (before roll) or PLAY1, and I
  // haven't already played a dev card this turn (server allows at most one).
  const canPlay =
    isMyTurn &&
    !myView.playedDevCard &&
    (cg.gameState === GameState.PLAY1 || cg.gameState === GameState.ROLL_OR_CARD);

  return (
    <div className={styles.section} data-testid="devcard-panel">
      <div className={styles.tradeRow}>
        <Button
          size="sm"
          variant="secondary"
          data-testid="buy-devcard"
          disabled={!canBuy}
          onClick={buyDevCard}
        >
          Buy dev card
        </Button>
        <span className={styles.pickerLabel} data-testid="devcard-deck-count">
          {cg.deckDevCardCount} left in deck
        </span>
      </div>

      {inventorySize(inv) === 0 ? (
        <p className={styles.devCardEmpty}>No development cards yet.</p>
      ) : (
        <div className={styles.devCards}>
          {playable.map(({ cardType, count, newCount }) => (
            <div
              key={cardType}
              className={styles.devCardRow}
              data-testid={`devcard-${cardType}`}
            >
              <span className={styles.devCardName}>
                {DEV_CARD_NAMES[cardType] ?? `Card ${cardType}`}
                {count + newCount > 1 ? ` ×${count + newCount}` : ''}
                {count === 0 && newCount > 0 && (
                  <span className={styles.devCardNew}> (new — next turn)</span>
                )}
              </span>
              <Button
                size="sm"
                variant="secondary"
                data-testid={PLAY_TESTID[cardType]}
                disabled={!canPlay || count <= 0}
                onClick={() => playCard(cardType)}
              >
                Play
              </Button>
            </div>
          ))}
          {vpEntries.map(([ct, n]) => (
            <div
              key={`vp-${ct}`}
              className={styles.devCardRow}
              data-testid={`devcard-vp-${ct}`}
            >
              <span className={styles.devCardName}>
                {DEV_CARD_NAMES[Number(ct)] ?? `VP card ${ct}`}
                {n > 1 ? ` ×${n}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * A +/- stepper grid over the five resources, used by the YOP / gold-pick and
 * discard dialogs. The caller controls the tally + per-resource maximums.
 */
function ResourceStepperGrid({
  tally,
  onChange,
  maxOf,
}: {
  tally: ResourceTally;
  onChange: (next: ResourceTally) => void;
  /** Max selectable for a resource (e.g. the hand count for discards). */
  maxOf: (type: ResourceValue) => number;
}): JSX.Element {
  const bump = (type: ResourceValue, delta: number): void => {
    const cur = tally[type] ?? 0;
    const next = Math.max(0, Math.min(maxOf(type), cur + delta));
    onChange({ ...tally, [type]: next });
  };
  return (
    <div className={styles.pickerGrid}>
      {RESOURCE_PICK.map((r) => (
        <div key={r.type} className={styles.pickerCell} data-resource={r.key}>
          <span className={styles.pickerIcon} aria-hidden="true">
            <GoodsIcon name={r.key} />
          </span>
          <span className={styles.pickerLabel}>{r.label}</span>
          <div className={styles.stepper}>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Remove ${r.label}`}
              data-testid={`pick-${r.key}-minus`}
              disabled={(tally[r.type] ?? 0) <= 0}
              onClick={() => bump(r.type, -1)}
            >
              −
            </Button>
            <span className={styles.stepperValue} data-testid={`pick-${r.key}-value`}>
              {tally[r.type] ?? 0}
            </span>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Add ${r.label}`}
              data-testid={`pick-${r.key}-plus`}
              disabled={(tally[r.type] ?? 0) >= maxOf(r.type)}
              onClick={() => bump(r.type, 1)}
            >
              +
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * All state-driven modal prompts for the local player:
 *  - Monopoly resource picker (WAITING_FOR_MONOPOLY)
 *  - Year-of-Plenty / gold-hex resource picker (WAITING_FOR_DISCOVERY /
 *    WAITING_FOR_PICK_GOLD_RESOURCE)
 *  - Discard dialog (WAITING_FOR_DISCARDS when this player must discard)
 *  - Victim chooser (after CHOOSEPLAYERREQUEST sets robVictims)
 *
 * Each renders only when its triggering condition holds. The Monopoly/YOP
 * pickers fire only on the current player's turn; discard can apply to any
 * player; the victim chooser applies to whoever moved the robber.
 */
function InteractionDialogs({
  cg,
  myView,
  isMyTurn,
}: {
  cg: CurrentGame;
  myView: PlayerView;
  isMyTurn: boolean;
}): JSX.Element {
  return (
    <>
      {isMyTurn &&
        cg.gameState === GameState.WAITING_FOR_MONOPOLY &&
        // C&K Trade Monopoly (itype 12) picks a commodity; the dev-card
        // Monopoly and C&K Resource Monopoly (itype 11) pick a resource.
        (cg.ckPendingMonopoly === CKProgressCard.TRADE_MONOPOLY ? (
          <CKCommodityPickDialog />
        ) : (
          <MonopolyDialog />
        ))}
      {isMyTurn && cg.gameState === GameState.WAITING_FOR_ROBBER_OR_PIRATE && (
        <RobberOrPirateDialog />
      )}
      {isMyTurn &&
        (cg.gameState === GameState.WAITING_FOR_DISCOVERY ||
          cg.gameState === GameState.WAITING_FOR_PICK_GOLD_RESOURCE) && (
          <PickResourcesDialog
            gold={cg.gameState === GameState.WAITING_FOR_PICK_GOLD_RESOURCE}
            count={
              cg.gameState === GameState.WAITING_FOR_DISCOVERY
                ? 2
                : myView.numPickGoldRes > 0
                  ? myView.numPickGoldRes
                  : 1
            }
          />
        )}
      {cg.gameState === GameState.WAITING_FOR_DISCARDS && cg.discardRequired > 0 && (
        <DiscardDialog count={cg.discardRequired} myView={myView} />
      )}
      {cg.robVictims !== null && (cg.robVictims.length > 0 || cg.robCanChooseNone) && (
        <VictimChooser cg={cg} victims={cg.robVictims} canChooseNone={cg.robCanChooseNone} />
      )}
    </>
  );
}

/**
 * Sea-board prompt (WAITING_FOR_ROBBER_OR_PIRATE): choose whether to move the
 * robber or the pirate ship. Sends SOCChoosePlayer with the CHOICE_MOVE_ROBBER
 * / CHOICE_MOVE_PIRATE special; the server then advances to PLACING_ROBBER or
 * PLACING_PIRATE, which the board handles via hex clicks.
 */
function RobberOrPirateDialog(): JSX.Element {
  return (
    <Dialog
      open
      onClose={() => undefined}
      hideCloseButton
      closeOnOverlayClick={false}
      title="Move the robber or the pirate?"
    >
      <div className={styles.robberChoiceGrid} data-testid="robber-or-pirate-dialog">
        <button
          type="button"
          className={styles.robberChoice}
          data-testid="choose-robber"
          onClick={() => choosePlayer(ChoosePlayerChoice.CHOICE_MOVE_ROBBER)}
        >
          <img className={styles.robberChoiceIcon} alt="" src="/board-pieces/robber.webp" />
          <span className={styles.robberChoiceCopy}>
            <strong>Robber</strong>
            <span>Move to a land hex, block that hex, then steal from an adjacent player.</span>
          </span>
        </button>
        <button
          type="button"
          className={styles.robberChoice}
          data-testid="choose-pirate"
          onClick={() => choosePlayer(ChoosePlayerChoice.CHOICE_MOVE_PIRATE)}
        >
          <img className={styles.robberChoiceIcon} alt="" src="/board-pieces/pirate.webp" />
          <span className={styles.robberChoiceCopy}>
            <strong>Pirate</strong>
            <span>Move to a sea hex, pressure ships nearby, then steal from a coastal route owner.</span>
          </span>
        </button>
      </div>
    </Dialog>
  );
}

/** Monopoly: choose one resource type for the whole table to surrender. */
function MonopolyDialog(): JSX.Element {
  return (
    <Dialog
      open
      onClose={() => undefined}
      hideCloseButton
      closeOnOverlayClick={false}
      title="Monopoly — choose a resource"
    >
      <div className={styles.picker} data-testid="monopoly-dialog">
        <p className={styles.pickerSummary}>
          Every other player gives you all of one resource type.
        </p>
        <div className={styles.monopolyButtons}>
          {RESOURCE_PICK.map((r) => (
            <Button
              key={r.type}
              variant="secondary"
              data-testid={`monopoly-${r.key}`}
              onClick={() => pickMonopoly(r.type)}
            >
              <GoodsIcon name={r.key} /> {r.label}
            </Button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}

/**
 * Year-of-Plenty / gold-hex resource picker: choose exactly `count` resources
 * from the bank, then confirm. For YOP `count` is 2; for a gold-hex pick it's
 * the number granted.
 */
function PickResourcesDialog({ gold, count }: { gold: boolean; count: number }): JSX.Element {
  const [tally, setTally] = useState<ResourceTally>({});
  const picked = tallyTotal(tally);
  const title = gold ? 'Gold hex — pick free resources' : 'Year of Plenty — pick 2 resources';
  return (
    <Dialog open onClose={() => undefined} hideCloseButton closeOnOverlayClick={false} title={title}>
      <div className={styles.picker} data-testid="pick-resources-dialog">
        <ResourceStepperGrid
          tally={tally}
          onChange={setTally}
          // Cap each at `count` so the total can't exceed the requirement.
          maxOf={(type) => Math.max(0, count - (picked - (tally[type] ?? 0)))}
        />
        <p className={styles.pickerSummary} data-testid="pick-summary">
          Picked {picked} of {count}: {describeTally(tally)}
        </p>
        <Button
          variant="primary"
          data-testid="pick-resources-confirm"
          disabled={picked !== count}
          onClick={() => pickResources(tally)}
        >
          Confirm
        </Button>
      </div>
    </Dialog>
  );
}

/** Discard dialog: choose exactly `count` cards from the hand to discard. */
function DiscardDialog({ count, myView }: { count: number; myView: PlayerView }): JSX.Element {
  const [tally, setTally] = useState<ResourceTally>({});
  const hand = handTally(myView);
  const chosen = tallyTotal(tally);
  const handTotal = tallyTotal(hand);
  const remaining = Math.max(0, handTotal - chosen);
  return (
    <Dialog
      open
      onClose={() => undefined}
      hideCloseButton
      closeOnOverlayClick={false}
      title={`Discard ${count} card${count === 1 ? '' : 's'}`}
    >
      <div className={styles.discardSheet} data-testid="discard-dialog">
        <div className={styles.discardHeader}>
          <span>
            Your hand
            <strong>{handTotal}</strong>
          </span>
          <span>
            Discard
            <strong>{count}</strong>
          </span>
          <span>
            Keep
            <strong>{Math.max(0, handTotal - count)}</strong>
          </span>
        </div>
        <p className={styles.pickerSummary}>
          The robber was rolled. Choose exactly {count} cards before play continues.
        </p>
        <DiscardResourceGrid
          hand={hand}
          tally={tally}
          required={count}
          chosen={chosen}
          onChange={setTally}
        />
        <p className={styles.pickerSummary} data-testid="discard-summary">
          Selected {chosen} of {count}: {describeTally(tally)}. You will keep {remaining}.
        </p>
        <Button
          variant="primary"
          data-testid="discard-confirm"
          disabled={chosen !== count}
          onClick={() => discard(tally)}
        >
          Discard
        </Button>
      </div>
    </Dialog>
  );
}

/** Compact discard grid that shows have / discard / keep for each resource. */
function DiscardResourceGrid({
  hand,
  tally,
  required,
  chosen,
  onChange,
}: {
  hand: ResourceTally;
  tally: ResourceTally;
  required: number;
  chosen: number;
  onChange: (next: ResourceTally) => void;
}): JSX.Element {
  const bump = (type: ResourceValue, delta: number): void => {
    const cur = tally[type] ?? 0;
    const have = hand[type] ?? 0;
    const maxForTotal = required - (chosen - cur);
    const next = Math.max(0, Math.min(have, maxForTotal, cur + delta));
    onChange({ ...tally, [type]: next });
  };
  return (
    <div className={styles.discardGrid}>
      {RESOURCE_PICK.map((r) => {
        const have = hand[r.type] ?? 0;
        const selected = tally[r.type] ?? 0;
        const maxForTotal = required - (chosen - selected);
        const max = Math.max(0, Math.min(have, maxForTotal));
        return (
          <div key={r.type} className={styles.discardCell} data-resource={r.key}>
            <span className={styles.pickerIcon} aria-hidden="true">
              <GoodsIcon name={r.key} />
            </span>
            <span className={styles.discardName}>{r.label}</span>
            <span className={styles.discardMeta}>
              Have <strong data-testid={`discard-have-${r.key}`}>{have}</strong>
            </span>
            <div className={styles.stepper}>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Discard fewer ${r.label}`}
                data-testid={`discard-${r.key}-minus`}
                disabled={selected <= 0}
                onClick={() => bump(r.type, -1)}
              >
                −
              </Button>
              <span className={styles.stepperValue} data-testid={`discard-${r.key}-value`}>
                {selected}
              </span>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Discard more ${r.label}`}
                data-testid={`discard-${r.key}-plus`}
                disabled={selected >= max}
                onClick={() => bump(r.type, 1)}
              >
                +
              </Button>
            </div>
            <span className={styles.discardMeta}>
              Keep <strong>{have - selected}</strong>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Victim chooser: pick which neighbouring player to rob. */
function VictimChooser({
  cg,
  victims,
  canChooseNone,
}: {
  cg: CurrentGame;
  victims: number[];
  canChooseNone: boolean;
}): JSX.Element {
  return (
    <Dialog
      open
      onClose={() => undefined}
      hideCloseButton
      closeOnOverlayClick={false}
      title="Choose a player to rob"
    >
      <div className={styles.victims} data-testid="rob-victim-dialog">
        <p className={styles.pickerSummary}>
          Steal one random resource from an adjacent player.
        </p>
        {victims.map((pn) => (
          <button
            key={pn}
            type="button"
            className={styles.victimButton}
            data-testid={`rob-victim-${pn}`}
            onClick={() => choosePlayer(pn)}
          >
            <span
              className={styles.swatch}
              style={{ backgroundColor: cg.playerViews[pn]?.color ?? '#999' }}
              aria-hidden="true"
            />
            <span className={styles.victimName}>{seatName(cg, pn)}</span>
            <span className={styles.victimCards}>
              {cg.playerViews[pn]?.resourceTotal ?? 0} card{(cg.playerViews[pn]?.resourceTotal ?? 0) === 1 ? '' : 's'}
            </span>
          </button>
        ))}
        {victims.length === 0 && canChooseNone && (
          <p className={styles.pickerSummary}>No adjacent player has a stealable card.</p>
        )}
        {canChooseNone && (
          <Button
            variant="ghost"
            data-testid="rob-victim-none"
            onClick={() => choosePlayer(-1)}
          >
            Rob no one
          </Button>
        )}
      </div>
    </Dialog>
  );
}

/**
 * The end-of-game overlay: names the winner and lists final VP per seated
 * player. Uses GAMESTATS final scores when available, falling back to derived
 * VP from the player views.
 */
function GameOverOverlay({ cg }: { cg: CurrentGame }): JSX.Element {
  const winner = cg.winnerPlayerNumber;
  const scoreOf = (pn: number): number =>
    cg.finalScores != null && pn < cg.finalScores.length
      ? cg.finalScores[pn]
      : cg.playerViews[pn]?.vp ?? 0;

  const seated = cg.playerViews.filter((v) => v.seated)
    .sort((a, b) => scoreOf(b.playerNumber) - scoreOf(a.playerNumber));

  return (
    <div className={styles.gameOver} data-testid="game-over" role="dialog" aria-modal="true">
      <div className={styles.gameOverCard}>
        <h2 className={styles.gameOverTitle}><img alt="" src="/board-pieces/crown.webp" />Game over</h2>
        <p className={styles.gameOverWinner} data-testid="game-over-winner">
          {winner >= 0 ? `${seatName(cg, winner)} wins!` : 'Game complete.'}
        </p>
        <ul className={styles.finalScores} data-testid="final-scores">
          {seated.map((v) => (
            <li
              key={v.playerNumber}
              className={styles.finalScoreRow}
              data-testid={`final-score-${v.playerNumber}`}
              data-winner={v.playerNumber === winner ? 'true' : 'false'}
            >
              <span className={styles.finalPortrait} style={{ borderColor: v.color }}>
                <Portrait seat={v.playerNumber} name={v.name} />
              </span>
              <span className={styles.finalScoreName}>{seatName(cg, v.playerNumber)}</span>
              <span>{scoreOf(v.playerNumber)} VP</span>
            </li>
          ))}
        </ul>
        <Button variant="primary" data-testid="game-over-leave" onClick={leaveGame}>
          Leave game
        </Button>
      </div>
    </div>
  );
}
