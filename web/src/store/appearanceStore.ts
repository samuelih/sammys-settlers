import { create } from 'zustand';
import type { ArtStyle, GameConnection, ThemeEvent } from '../net/GameConnection';

export type { ArtStyle } from '../net/GameConnection';

interface AppearanceState {
  serverTheme: { tiles: ArtStyle; portraits: ArtStyle } | null;
  status: 'idle' | Exclude<ThemeEvent['type'], 'state'> | ReturnType<GameConnection['sendTheme']>;
  canSendKey: boolean;
  unlocked: boolean;
  applyServerTheme: (tiles: ArtStyle, portraits: ArtStyle, key: string) => void;
  clearStatus: () => void;
}

let active: GameConnection | null = null;

export const useAppearanceStore = create<AppearanceState>((set) => ({
  serverTheme: null,
  status: 'idle',
  canSendKey: false,
  unlocked: false,
  applyServerTheme: (tiles, portraits, key) => {
    set({ status: active?.sendTheme(tiles, portraits, key) ?? 'offline' });
  },
  clearStatus: () => set({ status: 'idle' }),
}));

/** The server's broadcast is authoritative. Never carry an override to another session. */
export function bindAppearance(connection: GameConnection): void {
  active = connection;
  connection.onStateChange((state) => {
    if (connection === active && state !== 'connected') {
      useAppearanceStore.setState({ serverTheme: null, status: 'idle', canSendKey: false, unlocked: false });
    }
  });
  connection.onTheme((event) => {
    if (connection !== active) return;
    if (event.type === 'state') {
      const { tiles, portraits } = event;
      useAppearanceStore.setState({ serverTheme: { tiles, portraits }, canSendKey: connection.canSendKey });
    } else if (event.type === 'saved' || event.type === 'denied') {
      useAppearanceStore.setState({ status: event.type, unlocked: event.type === 'saved' });
    } else {
      useAppearanceStore.setState({ status: event.type });
    }
  });
}
