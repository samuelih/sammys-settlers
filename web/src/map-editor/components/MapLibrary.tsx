import { useEffect, useState, type JSX } from 'react';

import { Button, Dialog } from '../../components';
import { type CustomMap } from '../mapSchema';
import styles from './MapLibrary.module.css';

const STORAGE_KEY = 'sammys.map-editor.checkpoints.v1';

interface Checkpoint {
  id: string;
  name: string;
  savedAt: string;
  map: CustomMap;
}

interface LibraryData {
  version: 1;
  checkpoints: Checkpoint[];
}

type PendingAction =
  | { kind: 'rename' | 'delete' | 'restore'; id: string }
  | { kind: 'reset' };

export interface MapLibraryProps {
  map: CustomMap;
  onLoad: (map: CustomMap) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

class CorruptLibraryError extends Error {}

function isMapSnapshot(value: unknown): value is CustomMap {
  if (!isRecord(value) || typeof value.name !== 'string' || typeof value.shuffle !== 'boolean' ||
    (value.description !== undefined && typeof value.description !== 'string') ||
    (value.robberHex !== undefined && typeof value.robberHex !== 'string') ||
    (value.pirateHex !== undefined && typeof value.pirateHex !== 'string') ||
    (value.boardHeight !== undefined && !Number.isFinite(value.boardHeight)) ||
    (value.boardWidth !== undefined && !Number.isFinite(value.boardWidth)) ||
    !Array.isArray(value.playerCounts) || !value.playerCounts.every(Number.isFinite) ||
    !Array.isArray(value.landHexes) || !value.landHexes.every((hex: unknown) =>
      isRecord(hex) && typeof hex.type === 'string' && typeof hex.coord === 'string' &&
      typeof hex.diceNum === 'number' && Number.isFinite(hex.diceNum) &&
      (hex.landArea === undefined || Number.isFinite(hex.landArea)))) return false;
  if (value.ports !== undefined && (!Array.isArray(value.ports) || !value.ports.every((port: unknown) =>
    isRecord(port) && typeof port.type === 'string' && typeof port.edge === 'string' &&
    typeof port.facing === 'string'))) return false;
  if (value.landAreas !== undefined && (!Array.isArray(value.landAreas) || !value.landAreas.every((area: unknown) =>
    isRecord(area) && Number.isFinite(area.area) && Number.isFinite(area.count)))) return false;
  return true;
}

/** Check the storage envelope before allowing any write, so corrupt data is preserved. */
function readLibrary(): LibraryData {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (raw === null) return { version: 1, checkpoints: [] };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new CorruptLibraryError('The local checkpoint library is unreadable.');
  }
  if (!isRecord(data) || data.version !== 1 || !Array.isArray(data.checkpoints)) {
    throw new CorruptLibraryError('The local checkpoint library is unreadable.');
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const entry of data.checkpoints as unknown[]) {
    if (!isRecord(entry) || typeof entry.id !== 'string' || !entry.id ||
      typeof entry.name !== 'string' || !entry.name.trim() ||
      typeof entry.savedAt !== 'string' || !Number.isFinite(Date.parse(entry.savedAt)) ||
      !isMapSnapshot(entry.map) ||
      ids.has(entry.id) || names.has(entry.name.toLowerCase())) {
      throw new CorruptLibraryError('The local checkpoint library is unreadable.');
    }
    ids.add(entry.id);
    names.add(entry.name.toLowerCase());
  }
  return data as unknown as LibraryData;
}

/** Snapshot editor state, including incomplete maps, without canonicalizing or mutating it. */
function snapshot(map: CustomMap): CustomMap {
  return JSON.parse(JSON.stringify(map)) as CustomMap;
}

function newCheckpoint(name: string, map: CustomMap, existing: Checkpoint[]): Checkpoint {
  const stamp = new Date().toISOString();
  let suffix = 0;
  let id = stamp;
  while (existing.some((entry) => entry.id === id)) id = `${stamp}-${++suffix}`;
  return { id, name, savedAt: stamp, map: snapshot(map) };
}

function availableName(base: string, entries: Checkpoint[]): string {
  let name = base;
  let suffix = 2;
  while (entries.some((entry) => entry.name.toLowerCase() === name.toLowerCase())) {
    name = `${base} (${suffix++})`;
  }
  return name;
}

function loadInitial(): { entries: Checkpoint[]; error: string | null; corrupt: boolean } {
  try {
    return { entries: readLibrary().checkpoints, error: null, corrupt: false };
  } catch (error) {
    return {
      entries: [],
      error: 'Local checkpoints could not be read. Existing storage has been left untouched.',
      corrupt: error instanceof CorruptLibraryError,
    };
  }
}

/** Local, named snapshots for advanced map editing. Restores retain the current map as a checkpoint. */
export function MapLibrary({ map, onLoad }: MapLibraryProps): JSX.Element {
  const [initial] = useState(loadInitial);
  const [entries, setEntries] = useState(initial.entries);
  const [error, setError] = useState(initial.error);
  const [corrupt, setCorrupt] = useState(initial.corrupt);
  const [notice, setNotice] = useState('');
  const [name, setName] = useState('');
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [rename, setRename] = useState('');

  useEffect(() => {
    const sync = (event: StorageEvent): void => {
      if (event.key !== STORAGE_KEY && event.key !== null) return;
      const next = loadInitial();
      setEntries(next.entries);
      setError(next.error);
      setCorrupt(next.corrupt);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  // Read again before writing to preserve checkpoints added in another tab.
  const update = (change: (current: Checkpoint[]) => Checkpoint[]): boolean => {
    try {
      const current = readLibrary();
      const next = change(current.checkpoints);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, checkpoints: next }));
      setEntries(next);
      setError(null);
      setCorrupt(false);
      return true;
    } catch (e) {
      if (e instanceof CorruptLibraryError) setCorrupt(true);
      setError(e instanceof Error && e.message.startsWith('A checkpoint')
        ? e.message
        : 'Could not save local checkpoints. Check browser storage permissions or available space.');
      return false;
    }
  };

  const save = (): void => {
    const label = name.trim();
    if (!label) {
      setError('Enter a checkpoint name.');
      return;
    }
    if (update((current) => {
      if (current.some((entry) => entry.name.toLowerCase() === label.toLowerCase())) {
        throw new Error('A checkpoint with that name already exists.');
      }
      return [newCheckpoint(label, map, current), ...current];
    })) {
      setName('');
      setNotice(`Saved “${label}”.`);
    }
  };

  const selected = pending !== null && pending.kind !== 'reset'
    ? entries.find((entry) => entry.id === pending.id)
    : undefined;

  const confirm = (): void => {
    if (pending === null) return;
    if (pending.kind === 'reset') {
      try {
        try {
          const current = readLibrary();
          setEntries(current.checkpoints);
          setCorrupt(false);
          setError('Storage is readable again. Nothing was cleared.');
          setPending(null);
          return;
        } catch (error) {
          if (!(error instanceof CorruptLibraryError)) throw error;
        }
        window.localStorage.removeItem(STORAGE_KEY);
        setEntries([]);
        setError(null);
        setCorrupt(false);
        setNotice('Local checkpoint storage cleared.');
        setPending(null);
      } catch {
        setError('Could not clear local checkpoint storage.');
      }
      return;
    }
    if (selected === undefined) {
      setError('That checkpoint is no longer available.');
      setPending(null);
      return;
    }
    const label = rename.trim();
    if (pending.kind === 'rename' && !label) {
      setError('Enter a checkpoint name.');
      return;
    }
    let restored: CustomMap | null = null;
    const ok = update((current) => {
      const target = current.find((entry) => entry.id === pending.id);
      if (!target) throw new Error('A checkpoint is no longer available.');
      if (pending.kind === 'delete') return current.filter((entry) => entry.id !== target.id);
      if (pending.kind === 'rename') {
        if (current.some((entry) => entry.id !== target.id && entry.name.toLowerCase() === label.toLowerCase())) {
          throw new Error('A checkpoint with that name already exists.');
        }
        return current.map((entry) => entry.id === target.id ? { ...entry, name: label } : entry);
      }
      restored = snapshot(target.map);
      if (JSON.stringify(map) === JSON.stringify(target.map)) return current;
      const backupName = availableName('Before restore', current);
      return [newCheckpoint(backupName, map, current), ...current];
    });
    if (!ok) return;
    if (pending.kind === 'restore' && restored !== null) onLoad(restored);
    setNotice(pending.kind === 'restore' ? `Restored “${selected.name}”.`
      : pending.kind === 'delete' ? `Deleted “${selected.name}”.` : `Renamed to “${label}”.`);
    setPending(null);
  };

  return (
    <details className={styles.library} data-testid="map-library">
      <summary>Local checkpoints <span>({entries.length})</span></summary>
      <div className={styles.body}>
        <p>Save named snapshots in this browser. Restoring keeps your current map as a new checkpoint.</p>
        <form className={styles.saveForm} onSubmit={(event) => { event.preventDefault(); save(); }}>
          <label>
            Checkpoint name
            <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)}
              placeholder={map.name.trim() || 'Name this checkpoint'} />
          </label>
          <Button type="submit" size="sm" disabled={!name.trim() || corrupt}>Save checkpoint</Button>
        </form>
        {error && (
          <div className={styles.error} role="alert">
            {error}
            {corrupt && (
              <Button size="sm" variant="ghost" onClick={() => setPending({ kind: 'reset' })}>
                Clear unreadable storage
              </Button>
            )}
          </div>
        )}
        {notice && <p role="status">{notice}</p>}
        {entries.length === 0 ? <p>No checkpoints saved yet.</p> : (
          <ul className={styles.list}>
            {entries.map((entry) => (
              <li key={entry.id}>
                <div className={styles.entryTitle}>
                  <strong>{entry.name}</strong>
                  <time dateTime={entry.savedAt}>{new Date(entry.savedAt).toLocaleString()}</time>
                </div>
                <div className={styles.actions}>
                  <Button size="sm" variant="secondary" onClick={() => setPending({ kind: 'restore', id: entry.id })}>
                    Restore
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => {
                    setRename(entry.name);
                    setPending({ kind: 'rename', id: entry.id });
                  }}>Rename</Button>
                  <Button size="sm" variant="ghost" onClick={() => setPending({ kind: 'delete', id: entry.id })}>
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {pending !== null && (
        <Dialog open onClose={() => setPending(null)}
          title={pending.kind === 'reset' ? 'Clear local storage?' :
            pending.kind === 'delete' ? 'Delete checkpoint?' :
              pending.kind === 'rename' ? 'Rename checkpoint?' : 'Restore checkpoint?'}
          footer={<>
            <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
            <Button variant={pending.kind === 'delete' || pending.kind === 'reset' ? 'danger' : 'primary'}
              onClick={confirm}>{pending.kind === 'reset' ? 'Clear storage' :
                pending.kind === 'delete' ? 'Delete' : pending.kind === 'rename' ? 'Rename' : 'Restore'}</Button>
          </>}>
          {pending.kind === 'reset' ? <p>This permanently clears the unreadable checkpoint library.</p> :
            pending.kind === 'rename' ? (
              <label className={styles.rename}>Checkpoint name
                <input value={rename} maxLength={80} onChange={(event) => setRename(event.target.value)} />
              </label>
            ) : pending.kind === 'delete' ? <p>Delete “{selected?.name}”? This cannot be undone.</p> :
              <p>Load “{selected?.name}”? Your current map will be saved as a checkpoint first.</p>}
          {error && <p role="alert">{error}</p>}
        </Dialog>
      )}
    </details>
  );
}
