import { useEffect, useMemo, useState } from 'react';

import type { GameOptionDescriptor } from '../../protocol/gameOptions';
import { Button } from '../Button';
import { Dialog } from '../Dialog';
import { Spinner } from '../Spinner';
import { OptionField } from './OptionField';
import styles from './NewGameDialog.module.css';

/** Option keys promoted to the prominent block at the top of the dialog. */
const PROMINENT_KEYS: readonly string[] = ['PL', 'VP'];

export interface NewGameScenario {
  key: string;
  desc: string;
  group?: string;
  details?: string | null;
  meta?: string;
}

export interface NewGameDialogProps {
  /** Current connection nickname, used as the initial value. @since 2.7.00 */
  nickname?: string;
  /** Disable edits after the server has named this connection. @since 2.7.00 */
  nicknameLocked?: boolean;
  /** Whether the dialog is shown. Defaults to true for standalone use. */
  open?: boolean;
  /** Game options to render, one OptionField each. */
  options: GameOptionDescriptor[];
  /**
   * True while option discovery is still in flight (the options request was
   * sent but the option infos haven't all arrived); shows a spinner in the
   * options area instead of an empty/partial list.
   */
  optionsLoading?: boolean;
  /** Optional scenario choices; when provided, a scenario <select> is shown. */
  scenarios?: NewGameScenario[];
  /**
   * Create the game with the entered name/nick, the (possibly edited) option
   * descriptors, and the chosen scenario key (when scenarios are offered).
   */
  onCreate: (
    name: string,
    nick: string,
    chosenOptions: GameOptionDescriptor[],
    scenarioKey?: string,
  ) => void;
  /** Dismiss without creating. */
  onCancel: () => void;
}

/** Default nickname pre-filled into the dialog. */
const DEFAULT_NICK = 'WebPlayer';

/**
 * Modal for creating a new game. Presentational only — it holds local edit
 * state for the name, nickname, per-option values and the chosen scenario, and
 * hands them all back via {@link NewGameDialogProps.onCreate}. No network or
 * store access.
 *
 * Common options (PL = number of players, VP = victory points to win) are
 * pulled to a prominent block at the top; the rest scroll in a list below.
 */
export function NewGameDialog({
  nickname = DEFAULT_NICK,
  nicknameLocked = false,
  open = true,
  options,
  optionsLoading = false,
  scenarios,
  onCreate,
  onCancel,
}: NewGameDialogProps): JSX.Element {
  const [name, setName] = useState('');
  const [nick, setNick] = useState(nickname);
  const [scenarioKey, setScenarioKey] = useState<string>(scenarios?.[0]?.key ?? '');

  // Local editable copy of each option keyed by its descriptor key.
  const [values, setValues] = useState<Record<string, GameOptionDescriptor>>(() =>
    Object.fromEntries(options.map((o) => [o.key, o])),
  );

  // Keep a stable ordered view: prominent options first, the rest after.
  const { prominent, rest } = useMemo(() => {
    const prom: GameOptionDescriptor[] = [];
    const others: GameOptionDescriptor[] = [];
    for (const opt of options) {
      (PROMINENT_KEYS.includes(opt.key) ? prom : others).push(opt);
    }
    // Order the prominent block by the PROMINENT_KEYS sequence.
    prom.sort((a, b) => PROMINENT_KEYS.indexOf(a.key) - PROMINENT_KEYS.indexOf(b.key));
    return { prominent: prom, rest: others };
  }, [options]);

  const valueFor = (opt: GameOptionDescriptor): GameOptionDescriptor =>
    values[opt.key] ?? opt;

  useEffect(() => {
    if (scenarios == null || scenarios.length === 0) {
      return; // <--- Early return: no expansion choices available ---
    }
    if (!scenarios.some((sc) => sc.key === scenarioKey)) {
      setScenarioKey(scenarios[0].key);
    }
  }, [scenarioKey, scenarios]);

  const scenarioGroups = useMemo(() => {
    const groups = new Map<string, NewGameScenario[]>();
    for (const sc of scenarios ?? []) {
      const group = sc.group ?? 'Scenarios';
      groups.set(group, [...(groups.get(group) ?? []), sc]);
    }
    return Array.from(groups, ([group, items]) => ({ group, items }));
  }, [scenarios]);

  const selectedScenario = useMemo(
    () => scenarios?.find((sc) => sc.key === scenarioKey),
    [scenarioKey, scenarios],
  );
  const selectedGroup = selectedScenario?.group ?? 'Scenarios';

  const handleOptionChange = (updated: GameOptionDescriptor): void => {
    setValues((prev) => ({ ...prev, [updated.key]: updated }));
  };

  const handleCreate = (): void => {
    if (!name.trim() || optionsLoading) return; // <--- Early return: setup is incomplete ---
    const chosen = options.map((o) => values[o.key] ?? o);
    const chosenScenario =
      scenarios != null && scenarios.length > 0 ? scenarioKey || undefined : undefined;
    onCreate(name.trim(), nick.trim() || DEFAULT_NICK, chosen, chosenScenario);
  };

  const onSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    handleCreate();
  };

  const footer = (
    <>
      <Button variant="ghost" onClick={onCancel} data-testid="newgame-cancel">
        Cancel
      </Button>
      <Button
        variant="primary"
        onClick={handleCreate}
        disabled={name.trim() === '' || optionsLoading}
        data-testid="newgame-create"
      >
        Create game
      </Button>
    </>
  );

  return (
    <Dialog open={open} onClose={onCancel} title="New game" footer={footer}>
      <form className={styles.form} onSubmit={onSubmit}>
        <div className={styles.intro}>
          <span className={styles.eyebrow}>Game setup</span>
          <p>Choose a board and rules, then invite players from the game room.</p>
        </div>
        <div className={styles.identity}>
        <label className={styles.field}>
          <span className={styles.label}>Game name</span>
          <input
            className={styles.input}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            data-testid="newgame-name"
            autoComplete="off"
            spellCheck={false}
            autoFocus
          />
        </label>

        <label className={styles.field}>
          <span className={styles.label}>Nickname</span>
          <input
            className={styles.input}
            type="text"
            value={nick}
            disabled={nicknameLocked}
            onChange={(e) => setNick(e.target.value)}
            data-testid="newgame-nick"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        </div>

        {scenarios != null && scenarios.length > 0 && (
          <section className={styles.scenarios} aria-label="Choose a game type">
            <h3 className={styles.sectionTitle}>Choose a game type</h3>
            <div className={styles.groupGrid}>
              {scenarioGroups.map(({ group, items }) => (
                <button
                  key={group}
                  type="button"
                  className={styles.groupCard}
                  data-kind={scenarioArtwork(group)}
                  aria-pressed={selectedGroup === group}
                  onClick={() => {
                    if (selectedGroup !== group) setScenarioKey(items[0].key);
                  }}
                >
                  <strong>{group}</strong>
                  <span>{items.length === 1 ? '1 choice' : `${items.length} choices`}</span>
                </button>
              ))}
            </div>
            <div className={styles.field}>
            <label className={styles.label} htmlFor="newgame-expansion">
              Scenario or map
            </label>
            <select
              id="newgame-expansion"
              className={styles.select}
              value={scenarioKey}
              onChange={(e) => setScenarioKey(e.target.value)}
              data-testid="newgame-scenario"
            >
              {scenarioGroups.map(({ group, items }) => (
                <optgroup key={group} label={group}>
                  {items.map((sc) => (
                    <option key={sc.key} value={sc.key}>
                      {sc.desc}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {selectedScenario != null && (
              <div className={styles.scenarioDetails} data-testid="newgame-scenario-details">
                {selectedScenario.meta != null && (
                  <span className={styles.scenarioMeta}>{selectedScenario.meta}</span>
                )}
                {selectedScenario.details != null && selectedScenario.details !== '' && (
                  <p>{selectedScenario.details}</p>
                )}
              </div>
            )}
            </div>
          </section>
        )}

        {!optionsLoading && prominent.length > 0 && (
          <div className={styles.prominent} data-testid="newgame-prominent">
            <h3 className={styles.sectionTitle}>Players & victory</h3>
            {prominent.map((opt) => (
              <OptionField
                key={opt.key}
                option={valueFor(opt)}
                onChange={handleOptionChange}
              />
            ))}
          </div>
        )}

        <details className={styles.advanced} open={scenarios == null || scenarios.length === 0 ? true : undefined}>
          <summary>Additional rules <span>({rest.length})</span></summary>
          <div className={styles.field}>
          <div className={styles.optionList} data-testid="newgame-options">
            {optionsLoading ? (
              <span className={styles.loading} data-testid="newgame-options-loading">
                <Spinner size="sm" label="Loading game options" />
                Loading game options…
              </span>
            ) : rest.length > 0 ? (
              rest.map((opt) => (
                <OptionField
                  key={opt.key}
                  option={valueFor(opt)}
                  onChange={handleOptionChange}
                />
              ))
            ) : (
              <span className={styles.empty}>No additional options.</span>
            )}
          </div>
          </div>
        </details>

        {/* Hidden submit so Enter in a text field triggers Create. */}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}

/** Select a local terrain image for each scenario family. */
function scenarioArtwork(group: string): string {
  if (group === 'Base game') return 'land';
  if (group === 'Seafarers') return 'sea';
  if (group === 'Cities & Knights') return 'cities';
  if (group === 'Custom maps') return 'custom';
  return 'other';
}
