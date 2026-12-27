import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useAppearanceStore, type ArtStyle } from '../store/appearanceStore';

export const artStyles: readonly ArtStyle[] = ['nouveau', 'watercolor', 'oil', 'comic', 'clay'];

interface LocalArt {
  tiles: ArtStyle;
  portraits: ArtStyle;
  setArt: (tiles: ArtStyle, portraits: ArtStyle) => void;
}

/** A shared server selection temporarily takes priority over these device preferences. */
export const useLocalArt = create<LocalArt>()(persist((set) => ({
  tiles: 'nouveau',
  portraits: 'nouveau',
  setArt: (tiles, portraits) => set({ tiles, portraits }),
}), {
  name: 'settlers-art-v1',
  merge: (saved, initial) => {
    const stored = saved as Partial<LocalArt> | null;
    return {
      ...initial,
      tiles: artStyles.find(style => style === stored?.tiles) ?? initial.tiles,
      portraits: artStyles.find(style => style === stored?.portraits) ?? initial.portraits,
    };
  },
}));

export function useArtStyle(part: 'tiles' | 'portraits'): ArtStyle {
  const server = useAppearanceStore(state => state.serverTheme?.[part]);
  const local = useLocalArt(state => state[part]);
  return server ?? local;
}

function prefix(style: ArtStyle): string {
  return style === 'nouveau' ? '' : style + '-';
}

export function tileUrl(style: ArtStyle, tile: string): string {
  return `/board-tiles/${prefix(style)}${tile}.webp`;
}

export function portraitUrl(style: ArtStyle, subject: string): string {
  return `/portraits/${prefix(style)}${subject}.webp`;
}
