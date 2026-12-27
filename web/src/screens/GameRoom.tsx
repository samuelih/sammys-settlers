import { Portrait } from '../components/Portrait';
import { useEffect, useId, useState } from 'react';

import { Button, Panel, useToast } from '../components';
import { SeatLockState } from '../protocol';
import type { CurrentGame } from '../store/gameStore';
import {
  leaveGame,
  setSeatLock,
  sitDown,
  startGame,
  useGameStore,
} from '../store/gameStore';
import styles from './GameRoom.module.css';

const PLAYER_COLOR_NAMES = ['Blue', 'Red', 'Green', 'Orange', 'Purple', 'Brown'];

/**
 * One seat row in the game room. Shows the occupant (player or bot) or an
 * empty seat with a "Sit" button, plus a lock toggle that prevents a bot from
 * filling that seat when the game starts.
 */
function Seat({
  cg,
  seat,
}: {
  cg: CurrentGame;
  seat: number;
}): JSX.Element {
  const occupant = cg.players[seat];
  const lock = cg.seatLocks[seat];
  const locked = lock === SeatLockState.LOCKED;
  const isMine = cg.mySeat === seat;
  const canSit = occupant === null && cg.mySeat === -1;
  const colorName = PLAYER_COLOR_NAMES[seat] ?? `Seat ${seat + 1}`;

  const onSit = (): void => sitDown(seat);
  const onToggleLock = (): void =>
    setSeatLock(
      seat,
      locked ? SeatLockState.UNLOCKED : SeatLockState.LOCKED,
    );

  return (
    <li
      className={`${styles.seat} ${isMine ? styles.seatMine : ''}`}
      data-color={`p${seat}`}
      data-testid={`seat-${seat}`}
      data-occupied={occupant !== null ? 'true' : 'false'}
    >
      <div className={styles.seatHeader}>
        <span className={styles.seatNum}>
          <Portrait seat={seat} name={occupant?.name ?? colorName + " seat"} editable />
        </span>
        <div className={styles.seatInfo}>
          <span className={styles.seatLabel}>{colorName} · Seat {seat + 1}</span>
          {occupant !== null ? (
            <span
              className={styles.occupant}
              data-testid={`seat-occupant-${seat}`}
              data-robot={occupant.isRobot ? 'true' : 'false'}
            >
              {occupant.name}
              {occupant.isRobot && <span className={styles.botTag}> (bot)</span>}
              {isMine && <span className={styles.youTag}> (you)</span>}
            </span>
          ) : (
            <span className={styles.empty} data-testid={`seat-empty-${seat}`}>
              Empty {colorName.toLowerCase()} seat
            </span>
          )}
        </div>
      </div>

      <span className={styles.seatActions}>
        {occupant === null && canSit && (
          <Button
            variant="primary"
            size="sm"
            className={styles.seatButton}
            aria-label={`Sit in seat ${seat + 1} (${colorName})`}
            onClick={onSit}
            data-testid={`sit-${seat}`}
          >
            Sit
          </Button>
        )}
        {occupant === null && (
          <Button
            variant={locked ? 'danger' : 'ghost'}
            size="sm"
            className={styles.seatButton}
            onClick={onToggleLock}
            aria-pressed={locked}
            aria-label={locked ? `Unlock seat ${seat + 1}` : `Lock seat ${seat + 1}`}
            data-testid={`lock-${seat}`}
          >
            {locked ? 'Locked' : 'Lock'}
          </Button>
        )}
      </span>
    </li>
  );
}

/**
 * Game room for a joined-but-not-started game. Renders one seat per player,
 * lets the local client sit, lock/unlock vacant seats, start the game, or
 * leave. Once started, {@link Root} swaps this for the started view.
 *
 * The "practice vs bots" path: create a 4-player game, click Sit on seat 0,
 * leave the other seats unlocked, then Start — the server fills the three
 * unlocked empty seats with bots.
 */
export function GameRoom(): JSX.Element | null {
  const cg = useGameStore((s) => s.currentGame);
  const error = useGameStore((s) => s.error);
  const setError = useGameStore((s) => s.setError);
  const { showToast } = useToast();

  // Pending state after clicking Start: the button shows "Starting game…" until
  // the server's start broadcast advances the game state (Root then swaps to
  // the started view and unmounts this room).
  const [starting, setStarting] = useState(false);
  const startHintId = useId();

  // Surface server-side rejections received while in the room (e.g. SOCStatusMessage
  // non-OK svalues from a sit/start request). Show once, then clear so it does not
  // persist or re-fire. A rejection also ends the Start pending state so the
  // button is usable again. Hooks must run before the early return below.
  useEffect(() => {
    if (error != null && error !== '') {
      showToast(error, { variant: 'danger' });
      setError(undefined);
      setStarting(false);
    }
  }, [error, showToast, setError]);

  if (cg === null) {
    return null; // <--- Early return: no joined game ---
  }

  const seated = cg.players.filter((p) => p !== null);
  const humans = seated.filter((p) => p !== null && !p.isRobot).length;
  const bots = seated.filter((p) => p !== null && p.isRobot).length;
  const iAmSeated = cg.mySeat >= 0;

  const onStart = (): void => {
    setStarting(true);
    startGame();
  };
  const onLeave = (): void => leaveGame();

  return (
    <div className={styles.wrap} data-testid="game-room">
      <div className={styles.header}>
        <div className={styles.headerText}>
          <span className={styles.eyebrow}>Game room</span>
          <h2 className={styles.title} data-testid="game-room-name">
            {cg.gameName}
          </h2>
          <p className={styles.summary} data-testid="game-room-summary">
            {humans} player{humans === 1 ? '' : 's'}, {bots} bot
            {bots === 1 ? '' : 's'} · {cg.maxPlayers} seats
          </p>
          {cg.options !== '' && (
            <details className={styles.optionDetails}>
              <summary>Game options</summary>
              <span className={styles.options} data-testid="game-room-options">{cg.options}</span>
            </details>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className={styles.leave}
          aria-label="Leave game room"
          onClick={onLeave}
          data-testid="leave-game"
        >
          Leave
        </Button>
      </div>

      <Panel title={iAmSeated ? 'Table seats' : 'Choose a seat'} flushBody>
        <p className={styles.seatIntro}>
          {iAmSeated
            ? 'Invite friends to join. Tap a portrait to change it. Unlocked seats fill with bots at the start.'
            : 'Choose a player color to take your place at the table.'}
        </p>
        <ul className={styles.seats} data-testid="seat-list">
          {cg.players.map((_, seat) => (
            <Seat key={seat} cg={cg} seat={seat} />
          ))}
        </ul>
      </Panel>

      <div className={styles.actions}>
        <Button
          variant="primary"
          size="lg"
          onClick={onStart}
          disabled={!iAmSeated || starting}
          aria-describedby={!iAmSeated ? startHintId : undefined}
          data-pending={starting ? 'true' : 'false'}
          data-testid="start-game"
        >
          {starting ? 'Starting game…' : 'Start game'}
        </Button>
        {!iAmSeated && (
          <span id={startHintId} className={styles.hint} data-testid="start-hint">
            Sit down at a seat to start the game.
          </span>
        )}
      </div>
    </div>
  );
}
