// Tests for the GameRoom's Start-game pending state: after clicking Start, the
// button shows "Starting game…" and is disabled until the server's start
// broadcast advances the game (Root then swaps screens), and a server-side
// rejection (store error -> toast) re-enables it.

import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { ToastProvider } from '../components';
import { SeatLockState, SOCSetSeatLock } from '../protocol';
import { useGameStore } from '../store/gameStore';
import { GameRoom } from './GameRoom';

const GAME = 'cap';

function renderRoom(): void {
  render(
    <ToastProvider>
      <GameRoom />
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
});

describe('GameRoom start pending state', () => {
  it('shows "Starting game…" and disables the button after clicking Start', async () => {
    const user = userEvent.setup();
    renderRoom();

    const start = screen.getByTestId('start-game');
    expect(start).toBeEnabled();
    expect(start).toHaveTextContent('Start game');

    await user.click(start);

    expect(start).toBeDisabled();
    expect(start).toHaveTextContent('Starting game…');
    expect(start).toHaveAttribute('data-pending', 'true');
  });

  it('re-enables Start when the server rejects the request (error toast)', async () => {
    const user = userEvent.setup();
    renderRoom();

    await user.click(screen.getByTestId('start-game'));
    expect(screen.getByTestId('start-game')).toBeDisabled();

    // A non-OK SOCStatusMessage lands in store.error; the room toasts it and
    // ends the pending state so the user can try again.
    act(() => {
      useGameStore.getState().setError('This game requires 2 players.');
    });

    await waitFor(() => {
      expect(screen.getByTestId('start-game')).toBeEnabled();
    });
    expect(screen.getByTestId('start-game')).toHaveTextContent('Start game');
  });
});

describe('GameRoom accessible controls', () => {
  it('explains seat selection and distinguishes the local seat', () => {
    renderRoom();
    expect(screen.getByRole('heading', { name: 'Table seats' })).toBeInTheDocument();
    expect(screen.getByText(/Invite friends to join/)).toBeInTheDocument();
    expect(screen.getByTestId('seat-occupant-0')).toHaveTextContent('WebPlayer (you)');
    expect(screen.getByTestId('seat-0')).toHaveAttribute('data-color', 'p0');
  });

  it('labels empty-seat actions by seat number before the player sits', () => {
    const s = useGameStore.getState();
    s.resetLobby();
    s.setNickname('WebPlayer');
    s.joinGameAuth(GAME);

    renderRoom();

    expect(screen.getByRole('button', { name: 'Sit in seat 1 (Blue)' })).toBeInTheDocument();
    expect(screen.getByTestId('seat-empty-0')).toHaveTextContent('Empty blue seat');
    expect(screen.getByRole('button', { name: 'Lock seat 1' })).toBeInTheDocument();
    expect(screen.getByTestId('start-game')).toHaveAccessibleDescription(
      'Sit down at a seat to start the game.',
    );
  });

  it('labels room-level and locked-seat actions clearly', () => {
    useGameStore
      .getState()
      .applySeatLock(SOCSetSeatLock.forSeat(GAME, 1, SeatLockState.LOCKED));

    renderRoom();

    expect(screen.getByRole('button', { name: 'Leave game room' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unlock seat 2' })).toBeInTheDocument();
  });
});
