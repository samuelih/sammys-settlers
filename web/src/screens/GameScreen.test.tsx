// Render tests for the live in-game GameScreen: board, per-seat player panels
// (with current-player highlight), turn/state banner, dice display, the local
// hand breakdown, and the game log. The store is seeded directly (the wire path
// is covered by gameInGame.test.ts).

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '../components';
import {
  GameElementType,
  PlayerElementAction,
  PlayerElementType,
  SOCDiceResult,
  SOCGameElements,
  SOCPlayerElement,
  SOCPutPiece,
} from '../protocol';
import { PIECE_SETTLEMENT } from '../board/types';
import { useGameStore } from '../store/gameStore';
import { GameScreen } from './GameScreen';

const GAME = 'sea';

function renderGame(): void {
  render(
    <ToastProvider>
      <GameScreen />
    </ToastProvider>,
  );
}

beforeEach(() => {
  const s = useGameStore.getState();
  s.setStatus('connected');
  s.resetLobby();
  s.setNickname('WebPlayer');
  s.joinGameAuth(GAME);
  s.applySitDown(GAME, 0, 'WebPlayer', false);
  s.applySitDown(GAME, 1, 'droid 1', true);
  s.setGameState(GAME, 15); // ROLL_OR_CARD
  // No board is set: the screen shows a "Loading board…" placeholder, which is
  // sufficient for these panel/banner/dice/log assertions. The board-decode path
  // is covered by gameInGame.test.ts and BoardSVG.test.tsx.
});

describe('GameScreen', () => {
  it('switches and collapses the narrow-screen game panels', () => {
    renderGame();
    const menu = screen.getByRole('navigation', { name: 'Game panels' });
    const players = within(menu).getByRole('button', { name: 'Players' });
    const log = within(menu).getByRole('button', { name: 'Log' });
    expect(players).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(log);
    expect(players).toHaveAttribute('aria-pressed', 'false');
    expect(log).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(log);
    expect(log).toHaveAttribute('aria-pressed', 'false');
    expect(menu.closest('aside')).toHaveAttribute('data-mobile-collapsed', 'true');
  });

  it('renders a player panel per seat with name, color swatch, and resource total', () => {
    useGameStore.getState().applyPlayerElement(
      new SOCPlayerElement(GAME, 1, PlayerElementAction.SET, PlayerElementType.RESOURCE_COUNT, 4),
    );
    renderGame();

    const panel0 = screen.getByTestId('player-panel-0');
    expect(within(panel0).getByTestId('player-name-0')).toHaveTextContent('WebPlayer');
    expect(within(panel0).getByTestId('player-swatch-0')).toBeInTheDocument();

    const panel1 = screen.getByTestId('player-panel-1');
    expect(within(panel1).getByTestId('player-name-1')).toHaveTextContent('droid 1');
    expect(within(panel1).getByTestId('player-name-1')).toHaveTextContent('(bot)');
    expect(within(panel1).getByTestId('player-resources-1')).toHaveTextContent('4');
  });

  it('highlights the current player via data-current', () => {
    useGameStore.getState().applyGameElements(
      new SOCGameElements(GAME, [GameElementType.CURRENT_PLAYER], [1]),
    );
    renderGame();
    expect(screen.getByTestId('player-panel-1')).toHaveAttribute('data-current', 'true');
    expect(screen.getByTestId('player-panel-0')).toHaveAttribute('data-current', 'false');
  });

  it('shows the turn banner with the current player name and a state label', () => {
    useGameStore.getState().applyGameElements(
      new SOCGameElements(GAME, [GameElementType.CURRENT_PLAYER], [1]),
    );
    renderGame();
    const banner = screen.getByTestId('turn-banner');
    expect(banner).toHaveTextContent('droid 1');
    expect(banner).toHaveTextContent('Roll dice or play a card');
  });

  it('shows the dice display with the last roll total', () => {
    useGameStore.getState().applyDiceResult(new SOCDiceResult(GAME, 9, 4, 5, 6));
    renderGame();
    expect(screen.getByTestId('dice-total')).toHaveTextContent('9');
    expect(screen.getByTestId('dice-display')).toHaveAttribute('data-event-die', '6');
  });

  it('shows a placeholder dice display before any roll', () => {
    renderGame();
    const dice = screen.getByTestId('dice-display');
    expect(dice).toHaveAttribute('data-total', '');
  });

  it('replays dice feedback when consecutive rolls have the same total', () => {
    renderGame();
    const dice = screen.getByTestId('dice-display');
    act(() => {
      useGameStore.getState().applyDiceResult(new SOCDiceResult(GAME, 9, 4, 5, 0));
    });
    const first = Number(dice.getAttribute('data-roll-seq'));
    act(() => {
      useGameStore.getState().applyDiceResult(new SOCDiceResult(GAME, 9, 3, 6, 0));
    });
    expect(dice).toHaveAttribute('data-total', '9');
    expect(Number(dice.getAttribute('data-roll-seq'))).toBe(first + 1);
  });

  it('shows the local player per-resource breakdown', () => {
    useGameStore.getState().applyPlayerElement(
      new SOCPlayerElement(GAME, 0, PlayerElementAction.SET, PlayerElementType.WHEAT, 2),
    );
    renderGame();
    const mine = screen.getByTestId('my-resources');
    expect(within(mine).getByTestId('my-res-wheat')).toHaveTextContent('2');
  });

  it('updates the VP shown after placing a settlement', () => {
    useGameStore.getState().applyPutPiece(new SOCPutPiece(GAME, 0, PIECE_SETTLEMENT, 0x0204));
    renderGame();
    expect(screen.getByTestId('player-vp-0')).toHaveTextContent('1 VP');
  });

  it('renders the game log with appended lines', () => {
    useGameStore.getState().appendGameLog(GAME, 'It is your turn.');
    renderGame();
    expect(screen.getByTestId('game-log')).toHaveTextContent('It is your turn.');
  });

  it('renders player chat lines with the speaker nickname, distinct from server lines', () => {
    const s = useGameStore.getState();
    s.appendGameLog(GAME, 'It is your turn.');
    s.appendChatLog(GAME, 'Alice', 'anyone want wood?');
    renderGame();

    const log = screen.getByTestId('game-log');
    expect(log).toHaveTextContent('Alice: anyone want wood?');
    const lines = log.querySelectorAll('p');
    expect(lines[0]).toHaveAttribute('data-kind', 'server');
    expect(lines[0]).toHaveTextContent('It is your turn.');
    expect(lines[1]).toHaveAttribute('data-kind', 'chat');
  });
});

describe('GameScreen chat input', () => {
  it('renders the chat input row with Send disabled until text is entered', () => {
    renderGame();
    const input = screen.getByTestId('chat-input');
    const send = screen.getByTestId('chat-send');
    expect(input).toBeInTheDocument();
    expect(send).toBeDisabled();

    fireEvent.change(input, { target: { value: '   ' } });
    expect(send).toBeDisabled(); // whitespace-only is not sendable

    fireEvent.change(input, { target: { value: 'hello' } });
    expect(send).toBeEnabled();
  });

  it('Enter sends and clears the field; whitespace-only is kept unsent', () => {
    renderGame();
    const input = screen.getByTestId('chat-input');

    fireEvent.change(input, { target: { value: 'hello table' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input).toHaveValue(''); // submitted (send itself is wire-tested in gameChat.test.ts)

    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input).toHaveValue('   '); // not submitted, not cleared
  });

  it('keystrokes in the chat field do not leak to document-level key handlers', () => {
    renderGame();
    const spy = vi.fn();
    document.addEventListener('keydown', spy);
    try {
      fireEvent.keyDown(screen.getByTestId('chat-input'), { key: 'Enter' });
      fireEvent.keyDown(screen.getByTestId('chat-input'), { key: 'r' });
      expect(spy).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', spy);
    }
  });
});

describe('GameScreen leave confirmation', () => {
  it('asks for confirmation and keeps playing on cancel', async () => {
    const user = userEvent.setup();
    renderGame();

    await user.click(screen.getByTestId('leave-game'));
    expect(screen.getByTestId('leave-confirm-dialog')).toBeInTheDocument();

    await user.click(screen.getByTestId('leave-cancel'));
    expect(screen.queryByTestId('leave-confirm-dialog')).not.toBeInTheDocument();
    expect(useGameStore.getState().currentGame).not.toBeNull();
  });

  it('leaves the game only after confirming', async () => {
    const user = userEvent.setup();
    renderGame();

    await user.click(screen.getByTestId('leave-game'));
    expect(useGameStore.getState().currentGame).not.toBeNull();

    await user.click(screen.getByTestId('leave-confirm'));
    expect(useGameStore.getState().currentGame).toBeNull();
  });
});
