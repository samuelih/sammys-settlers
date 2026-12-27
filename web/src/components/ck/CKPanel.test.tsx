import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { GameState } from '../../protocol';
import { useGameStore } from '../../store/gameStore';
import { CKPanel } from './CKPanel';

beforeEach(() => {
  const store = useGameStore.getState();
  store.resetLobby();
  store.setNickname('Navigator');
  store.setGames([{ name: 'expansion', options: '_SC_CK=t,_CK_IMP=t,_CK_KNI=t,_CK_PROG=t,_CK_BARB=t,_CK_METR=t', started: false }]);
  store.joinGameAuth('expansion');
  store.applySitDown('expansion', 0, 'Navigator', false);
  store.setGameState('expansion', GameState.PLAY1);
});

describe('Cities & Knights panel accessibility', () => {
  it('names the improvement actions and exposes their levels', () => {
    const cg = useGameStore.getState().currentGame!;
    render(<CKPanel cg={cg} myView={cg.playerViews[0]} isMyTurn />);
    expect(screen.getByRole('heading', { name: 'City improvements' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Build Trade improvement' })).toBeDisabled();
    expect(screen.getAllByRole('img', { name: 'Level 0 of 5' })).toHaveLength(3);
  });

  it('exposes the barbarian track as progress and keeps reference available to observers', () => {
    const cg = useGameStore.getState().currentGame!;
    render(<CKPanel cg={cg} myView={null} isMyTurn={false} />);
    const track = screen.getByRole('progressbar', { name: 'Barbarian strength' });
    expect(track).toHaveAttribute('aria-valuemin', '0');
    expect(track).toHaveAttribute('aria-valuemax', '7');
    expect(screen.getByText('Official expansion reference').closest('details')).not.toHaveAttribute('open');
    expect(screen.queryByRole('heading', { name: 'Knights' })).not.toBeInTheDocument();
  });
});
