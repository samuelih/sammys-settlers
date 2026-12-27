import { useState } from 'react';

import { Button, Panel } from '../components';
import { DEFAULT_HOST, DEFAULT_PORT } from '../net/GameConnection';
import { connectStore, useGameStore } from '../store/gameStore';
import { HarborMark } from './HarborMark';
import styles from './ConnectScreen.module.css';

/**
 * Connection screen: host/port inputs and a Connect button. On submit it kicks
 * off connectStore(), which creates the GameConnection and wires it to the
 * store. Status/errors come straight from the store so the UI reflects the
 * live connection lifecycle (connecting -> connected, or error).
 */
export function ConnectScreen(): JSX.Element {
  const status = useGameStore((s) => s.status);
  const error = useGameStore((s) => s.error);

  const [host, setHost] = useState(DEFAULT_HOST);
  const [port, setPort] = useState(String(DEFAULT_PORT));

  const connecting = status === 'connecting';

  const onConnect = (): void => {
    const portNum = Number(port);
    connectStore(host.trim() || DEFAULT_HOST, Number.isInteger(portNum) ? portNum : DEFAULT_PORT);
  };

  const onSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!connecting) onConnect();
  };

  return (
    <div className={styles.wrap} data-testid="connect-screen">
      <div className={styles.content}>
        <div className={styles.hero}>
          <span className={styles.eyebrow}><HarborMark />Island strategy</span>
          <h1 className={styles.heroTitle}>Sammy’s<br />Settlers</h1>
          <p className={styles.heroSubtitle}>
            Build a settlement, trade with friends, or challenge the bots.
          </p>
        </div>

        <Panel title="Connect to server" className={styles.panel}>
          <form className={styles.form} onSubmit={onSubmit}>
            <div className={styles.row}>
              <label className={`${styles.field} ${styles.fieldHost}`}>
                <span className={styles.label}>Host</span>
                <input
                  className={styles.input}
                  type="text"
                  name="host"
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  data-testid="host-input"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label className={`${styles.field} ${styles.fieldPort}`}>
                <span className={styles.label}>Port</span>
                <input
                  className={styles.input}
                  inputMode="numeric"
                  type="number"
                  min="1"
                  max="65535"
                  required
                  name="port"
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  data-testid="port-input"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
            </div>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              disabled={connecting}
              data-testid="connect-button"
            >
              {connecting ? 'Connecting…' : 'Connect'}
            </Button>
          </form>

          <div className={styles.statusBar}>
            <span className={styles.statusDot} data-status={status} aria-hidden="true" />
            <p className={styles.status} data-testid="connect-status" role="status">
              {statusText(status)}
            </p>
          </div>
          {error != null && error !== '' && (
            <p className={styles.error} data-testid="connect-error" role="alert">
              {error}
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}

/** Human-readable label for a connection status. */
function statusText(status: string): string {
  switch (status) {
    case 'connecting':
      return 'Connecting to server…';
    case 'connected':
      return 'Connected.';
    case 'error':
      return 'Connection error.';
    default:
      return 'Not connected.';
  }
}
