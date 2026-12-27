import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SOCVersion } from '../protocol';
import { connectStore, disconnectStore } from './gameStore';
import { useAppearanceStore } from './appearanceStore';

class Socket {
  static current: Socket;
  readyState = 1;
  onopen?: () => void;
  onmessage?: (message: { data: string }) => void;
  onclose?: () => void;
  send = vi.fn();

  constructor(readonly url: string) {
    Socket.current = this;
  }

  receive(data: string): void {
    this.onmessage?.({ data });
  }

  close(): void {
    this.readyState = 3;
    this.onclose?.();
  }
}

const state = useAppearanceStore.getState;
const greeting = new SOCVersion(2700, '2.7.00', null, null, null).toCmd();
const theme = '@theme|state|oil|comic';

function open(host: string): Socket {
  connectStore(host, 8888);
  const socket = Socket.current;
  socket.onopen?.();
  socket.receive(greeting);
  socket.send.mockClear();
  socket.receive(theme);
  return socket;
}

beforeEach(() => vi.stubGlobal('WebSocket', Socket));
afterEach(() => {
  disconnectStore();
  vi.unstubAllGlobals();
});

describe('server appearance', () => {
  it('requires a greeting and valid state, and isolates controls from SOC handlers', () => {
    const connection = connectStore();
    const socket = Socket.current;
    socket.onopen?.();
    socket.receive(theme);
    expect(state().serverTheme).toBeNull();
    socket.receive(greeting);
    const seen = vi.fn();
    connection.onMessage(seen);
    socket.receive('@theme|state|unknown|oil');
    socket.receive('@theme|state|clay|oil|extra');
    socket.receive('@theme|set|clay|oil|secret');
    expect(state().canSendKey).toBe(false);
    state().applyServerTheme('oil', 'clay', 'secret');
    expect(socket.send).toHaveBeenCalledTimes(1);
    socket.receive(theme);
    expect(state().serverTheme).toEqual({ tiles: 'oil', portraits: 'comic' });
    expect(seen).not.toHaveBeenCalled();
  });

  it.each(['localhost', '127.0.0.1', '[::1]', '::1', 'wss://games.example'])(
    'sends on %s only after advertisement, and waits for a broadcast before changing art', (host) => {
      const socket = open(host);
      expect(state().canSendKey).toBe(true);
      state().applyServerTheme('watercolor', 'nouveau', 'secret');
      expect(socket.send).toHaveBeenCalledWith('@theme|set|watercolor|nouveau|secret');
      expect(state().status).toBe('saving');
      expect(JSON.stringify(state())).not.toContain('secret');
      socket.receive('@theme|saved');
      expect(state().status).toBe('saved');
      expect(state().serverTheme?.tiles).toBe('oil');
      socket.receive('@theme|state|watercolor|nouveau');
      expect(state().serverTheme?.tiles).toBe('watercolor');
    },
  );

  it.each(['games.example', 'localhost.example', '127.0.0.1.example', 'localhost@games.example'])(
    'receives themes but blocks keys on plaintext %s', (host) => {
      const socket = open(host);
      expect(state().serverTheme?.tiles).toBe('oil');
      expect(state().canSendKey).toBe(false);
      state().applyServerTheme('clay', 'oil', 'secret');
      expect(state().status).toBe('insecure');
      expect(socket.send).not.toHaveBeenCalled();
    },
  );

  it('uses secure WebSockets by default on HTTPS pages', () => {
    vi.stubGlobal('location', { protocol: 'https:' });
    expect(open('games.example').url).toBe('wss://games.example:8888');
    expect(state().canSendKey).toBe(true);
  });

  it('allows empty keys only on the authenticated socket until denial or disconnect', () => {
    const socket = open('localhost');
    const apply = () => state().applyServerTheme('clay', 'oil', '');
    apply();
    expect(state().unlocked).toBe(false);
    expect(socket.send).not.toHaveBeenCalled();
    state().applyServerTheme('clay', 'comic', 'secret');
    socket.receive('@theme|saved');
    socket.receive(theme);
    state().clearStatus();
    expect(state().unlocked).toBe(true);
    apply();
    expect(socket.send).toHaveBeenLastCalledWith('@theme|set|clay|oil|');
    socket.receive('@theme|error|denied');
    expect(state().unlocked).toBe(false);
    apply();
    expect(socket.send).toHaveBeenCalledTimes(2);
    socket.receive('@theme|saved');
    const replacement = open('localhost');
    expect(state().unlocked).toBe(false);
    apply();
    expect(replacement.send).not.toHaveBeenCalled();
    replacement.receive('@theme|saved');
    replacement.close();
    expect(state().unlocked).toBe(false);
  });

  it('rejects invalid input, reports server errors and resets on reconnect and close', () => {
    const socket = open('localhost');
    state().applyServerTheme('clay', 'oil', 'bad|key');
    expect(state().status).toBe('invalid');
    expect(socket.send).not.toHaveBeenCalled();
    for (const reason of ['denied', 'invalid', 'storage']) {
      socket.receive(`@theme|error|${reason}`);
      expect(state().status).toBe(reason);
      state().clearStatus();
      expect(state().status).toBe('idle');
    }
    connectStore('localhost');
    expect(state().serverTheme).toBeNull();
    expect(state().canSendKey).toBe(false);
    open('localhost').close();
    expect(state().serverTheme).toBeNull();
    state().applyServerTheme('oil', 'oil', 'secret');
    expect(state().status).toBe('offline');
  });
});
