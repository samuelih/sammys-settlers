import { act, render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { TerrainTexture } from '../board/pieces/TerrainTexture';
import { Portrait } from '../components/Portrait';
import { useAppearanceStore } from '../store/appearanceStore';
import { useLocalArt } from './art';

it('updates a mounted board and portraits together and restores local styles on disconnect', () => {
  useLocalArt.getState().setArt('clay', 'watercolor');
  const { container } = render(<>
    <svg><TerrainTexture kind="wood" /></svg>
    <Portrait seat={0} name="Captain" />
  </>);
  const expectArtwork = (tile: string, portrait: string) => {
    expect(container.querySelector('image')).toHaveAttribute('href', '/board-tiles/' + tile + 'wood.webp');
    expect(container.querySelector('img')).toHaveAttribute('src', '/portraits/' + portrait + 'captain.webp');
  };
  expectArtwork('clay-', 'watercolor-');
  act(() => useAppearanceStore.setState({ serverTheme: { tiles: 'oil', portraits: 'comic' } }));
  expectArtwork('oil-', 'comic-');
  act(() => useAppearanceStore.setState({ serverTheme: { tiles: 'nouveau', portraits: 'nouveau' } }));
  expectArtwork('', '');
  act(() => useAppearanceStore.setState({ serverTheme: null }));
  expectArtwork('clay-', 'watercolor-');
});
