import { useEffect, useState } from 'react';
import { useAppearanceStore, type ArtStyle } from '../store/appearanceStore';
import { portraitUrl, tileUrl, useLocalArt } from '../theme/art';
import { Button } from './Button';
import styles from './AppearancePanel.module.css';

const choices: ReadonlyArray<[ArtStyle, string]> = [
  ['nouveau', 'Art Nouveau'],
  ['watercolor', 'Watercolor'],
  ['oil', 'Gothic oil'],
  ['comic', 'Adventure comic'],
  ['clay', 'Clay'],
];

const messages = {
  idle: '',
  saving: 'Saving appearance…',
  saved: 'Appearance updated for everyone on this server.',
  denied: 'The server rejected the admin key. Check the key and try again.',
  invalid: 'The server could not accept these settings. Check your selections and key.',
  storage: 'The server could not save the appearance. Try again later.',
  offline: 'The server is offline. Reconnect to try again.',
  insecure: 'Use a secure WebSocket connection (wss://) or a local server to send an admin key.',
};

type ArtPair = { tiles: ArtStyle; portraits: ArtStyle };

function Sample({ tiles, portraits }: ArtPair): JSX.Element {
  return (
    <span className={styles.sample} aria-hidden="true">
      <img src={tileUrl(tiles, 'wood')} alt="" />
      <img src={portraitUrl(portraits, 'king')} alt="" />
    </span>
  );
}

/** Server changes remain a preview until the administrator submits the form. */
export function AppearancePanel(): JSX.Element {
  const { serverTheme, status, canSendKey, unlocked, clearStatus, applyServerTheme } = useAppearanceStore();
  const local = useLocalArt();
  const [draft, setDraft] = useState<ArtPair | null>(null);
  const selection = serverTheme ? draft ?? serverTheme : local;
  const saving = status === 'saving';
  const [valid, setValid] = useState(false);

  useEffect(() => {
    setDraft(null);
    setValid(false);
  }, [serverTheme?.tiles, serverTheme?.portraits, canSendKey, unlocked]);
  useEffect(() => () => clearStatus(), [clearStatus]);

  function choose(pair: ArtPair): void {
    if (serverTheme) {
      clearStatus();
      setDraft(pair);
    } else {
      local.setArt(pair.tiles, pair.portraits);
    }
  }

  return (
    <div className={styles.panel} data-testid="appearance-panel">
      <p className={styles.intro}>
        {serverTheme && unlocked
          ? 'Admin access is active for this connection. Applying a style changes the art for everyone on the server.'
          : serverTheme
          ? 'Preview a style or mix two. An admin key is required to change the art for everyone on this server.'
          : 'Server appearance controls are unavailable. Changes are saved only on this device.'}
      </p>
      <div className={styles.presets} role="group" aria-label="Art presets">
        {choices.map(([style, name]) => (
          <button
            type="button"
            key={style}
            disabled={saving}
            aria-pressed={selection.tiles === style && selection.portraits === style}
            onClick={() => choose({ tiles: style, portraits: style })}
          >
            <Sample tiles={style} portraits={style} />
            {name}
          </button>
        ))}
      </div>
      <div className={styles.mix}>
        <Sample {...selection} />
        {(['tiles', 'portraits'] as const).map((part) => (
          <label key={part}>
            {part === 'tiles' ? 'Board tiles' : 'Portraits'}
            <select
              disabled={saving}
              value={selection[part]}
              onChange={(e) => choose({ tiles: selection.tiles, portraits: selection.portraits,
                [part]: e.target.value as ArtStyle })}
            >
              {choices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        ))}
      </div>
      {serverTheme && unlocked && (
        <Button
          disabled={saving}
          onClick={() => applyServerTheme(selection.tiles, selection.portraits, '')}
        >
          Apply to server
        </Button>
      )}
      {serverTheme && !unlocked && canSendKey && (
        <form
          className={styles.admin}
          autoComplete="off"
          key={serverTheme.tiles + serverTheme.portraits}
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            if (!valid || saving || !form.checkValidity()) return;
            const key = String(new FormData(form).get('key'));
            form.reset();
            setValid(false);
            applyServerTheme(selection.tiles, selection.portraits, key);
          }}
        >
          <label>
            Admin key
            <input
              name="key"
              type="password"
              autoComplete="off"
              disabled={saving}
              required
              pattern={'[^\\s\\x7c]{16,}'}
              aria-describedby="admin-key-hint"
              onChange={(event) => setValid(event.currentTarget.validity.valid)}
            />
          </label>
          <Button type="submit" disabled={saving || !valid}>Apply to server</Button>
          <small id="admin-key-hint">Use at least 16 characters without spaces or vertical bars.</small>
        </form>
      )}
      {serverTheme && <p role="status">{canSendKey || unlocked ? messages[status] : messages.insecure}</p>}
    </div>
  );
}
