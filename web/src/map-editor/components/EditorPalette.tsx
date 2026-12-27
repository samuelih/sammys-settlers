import { useArtStyle } from '../../theme/art';
import type { JSX } from 'react';

import { Button, Panel } from '../../components';
import {
  type CustomMap,
  type HexTypeName,
  type PortTypeName,
  type FacingName,
  HEX_TYPE_NAMES,
  CANONICAL_PORT_TYPE_NAMES,
  FACING_NAMES,
  SUPPORTED_PLAYER_COUNTS,
  canonicalPortTypeName,
} from '../mapSchema';
import type { EditorTool } from './EditorCanvas';
import type { HexKind } from '../../board/types';
import { terrainTextureFor } from '../../board/pieces/TerrainTexture';
import styles from './EditorPalette.module.css';

/** Hex-type -> swatch fill CSS variable, matching the canvas/board theme tokens. */
const HEX_SWATCH_VAR: Record<HexTypeName, string> = {
  clay: 'var(--hex-fill-clay)',
  ore: 'var(--hex-fill-ore)',
  sheep: 'var(--hex-fill-sheep)',
  wheat: 'var(--hex-fill-wheat)',
  wood: 'var(--hex-fill-wood)',
  desert: 'var(--hex-fill-desert)',
  gold: 'var(--hex-fill-gold)',
  water: 'var(--hex-fill-water)',
};

/** Valid dice numbers a resource hex may carry (0 = no number). */
const DICE_CHOICES = [0, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12] as const;

export interface EditorPaletteProps {
  map: CustomMap;
  /** Show scenario settings and detailed placement controls. */
  advanced?: boolean;
  /** Currently-selected edit tool. */
  tool: EditorTool;
  onToolChange: (tool: EditorTool) => void;

  /** Currently-selected hex type (used by the hex tool). */
  hexType: HexTypeName;
  onHexTypeChange: (t: HexTypeName) => void;

  /** Dice number the dice tool applies on click. */
  diceNum: number;
  onDiceNumChange: (n: number) => void;

  /** Land-area number new hexes are tagged with. */
  landArea: number;
  onLandAreaChange: (n: number) => void;

  /** Port tool selections. */
  portType: PortTypeName;
  onPortTypeChange: (t: PortTypeName) => void;
  portFacing: FacingName;
  onPortFacingChange: (f: FacingName) => void;
  onSmartPorts: () => void;
  onClearPorts: () => void;

  /** Metadata edits. */
  onNameChange: (name: string) => void;
  onDescriptionChange: (d: string) => void;
  onTogglePlayerCount: (c: number) => void;
  onPlayerCountsChange: (counts: readonly number[]) => void;
  onShuffleChange: (b: boolean) => void;
}

/** The selectable editor tools, with labels. */
const TOOLS: ReadonlyArray<{ id: EditorTool; label: string }> = [
  { id: 'hex', label: 'Terrain' },
  { id: 'dice', label: 'Numbers' },
  { id: 'erase', label: 'Eraser' },
  { id: 'port', label: 'Ports' },
  { id: 'robber', label: 'Robber' },
  { id: 'pirate', label: 'Pirate' },
  { id: 'area', label: 'Land area' },
];

/** Authoring presets: custom maps stay standard-rules but advertise player support. */
const PROFILES: ReadonlyArray<{ id: string; label: string; counts: readonly number[] }> = [
  { id: 'duel', label: '2P Duel', counts: [2] },
  { id: 'classic', label: '3-4P Classic', counts: [3, 4] },
  { id: 'six', label: '6P Expansion', counts: [4, 6] },
  { id: 'all', label: 'All Counts', counts: [2, 3, 4, 6] },
];

/**
 * The editor palette / toolbar (left rail). Selects the active tool, the hex type
 * and dice number to paint, the port type + facing, the land area for new hexes,
 * and edits the map metadata (name/description/playerCounts/shuffle). All state is
 * lifted to the parent screen; this component is presentational.
 */
export function EditorPalette(props: EditorPaletteProps): JSX.Element {
  const {
    map,
    advanced = true,
    tool,
    onToolChange,
    hexType,
    onHexTypeChange,
    diceNum,
    onDiceNumChange,
    landArea,
    onLandAreaChange,
    portType,
    onPortTypeChange,
    portFacing,
    onPortFacingChange,
    onSmartPorts,
    onClearPorts,
    onNameChange,
    onDescriptionChange,
    onTogglePlayerCount,
    onPlayerCountsChange,
    onShuffleChange,
  } = props;
  const tileStyle = useArtStyle('tiles');
  const activeProfile = PROFILES.find((profile) => sameCounts(profile.counts, map.playerCounts));

  return (
    <Panel title="Tools & Palette" data-testid="editor-palette" className={styles.palette}>
      {/* Active tool */}
      <div className={styles.group}>
        <span className={styles.groupLabel}>Painting tools</span>
        <div className={styles.toolRow} role="radiogroup" aria-label="Editor tool">
          {TOOLS.filter((t) => advanced || t.id !== 'area').map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={tool === t.id}
              data-testid={`editor-tool-${t.id}`}
              className={`${styles.tool}${tool === t.id ? ` ${styles.toolActive}` : ''}`}
              onClick={() => onToolChange(t.id)}
            >
              <ToolIcon tool={t.id} />
              <span>{t.label}</span>
              {t.id === 'erase' && <kbd>E</kbd>}
            </button>
          ))}
        </div>
        <p className={styles.hint}>
          {toolHint(tool)}
        </p>
      </div>

      {/* Hex-type palette */}
      <div className={styles.group} data-tool-section="hex" data-active={tool === 'hex'}>
        <span className={styles.groupLabel}>Terrain palette</span>
        <div className={styles.swatchRow} role="radiogroup" aria-label="Hex type">
          {HEX_TYPE_NAMES.map((name) => {
            const textureHref = terrainTextureFor(name as HexKind, tileStyle);
            return (
              <button
                key={name}
                type="button"
                role="radio"
                aria-checked={hexType === name}
                data-testid={`editor-hextype-${name}`}
                className={`${styles.swatch}${hexType === name ? ` ${styles.swatchActive}` : ''}`}
                onClick={() => { onHexTypeChange(name); onToolChange('hex'); }}
              >
                <span
                  className={styles.swatchChip}
                  style={{
                    backgroundColor: HEX_SWATCH_VAR[name],
                    backgroundImage: textureHref ? `url(${textureHref})` : undefined,
                  }}
                  aria-hidden="true"
                />
                {name !== 'water' && name !== 'desert' && (
                  <img className={styles.good} alt="" draggable={false} src={`/goods/${name}.webp`} />
                )}
                <span className={styles.swatchName}>{name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dice number */}
      <div className={styles.field} data-tool-section="dice" data-active={tool === 'dice'}>
        <label className={styles.fieldLabel} htmlFor="editor-dice-select">
          Dice number (for Dice tool)
        </label>
        <select
          id="editor-dice-select"
          data-testid="editor-dice"
          className={styles.select}
          value={diceNum}
          onChange={(e) => onDiceNumChange(Number(e.target.value))}
        >
          {DICE_CHOICES.map((n) => (
            <option key={n} value={n}>
              {n === 0 ? 'none' : n}
            </option>
          ))}
        </select>
      </div>

      {/* Land area */}
      {advanced && <div className={styles.field} data-tool-section="area" data-active={tool === 'area'}>
        <label className={styles.fieldLabel} htmlFor="editor-landarea">
          Active land area
        </label>
        <input
          id="editor-landarea"
          data-testid="editor-landarea"
          className={styles.input}
          type="number"
          min={1}
          max={9}
          value={landArea}
          onChange={(e) => onLandAreaChange(Math.max(1, Number(e.target.value) || 1))}
        />
      </div>}

      {/* Port tool config */}
      <div className={styles.group} data-tool-section="port" data-active={tool === 'port'}>
        <span className={styles.groupLabel}>Port</span>
        <div className={styles.inlineRow}>
          <select
            data-testid="editor-port-type"
            aria-label="Port type"
            className={styles.select}
            value={canonicalPortTypeName(portType)}
            onChange={(e) => onPortTypeChange(canonicalPortTypeName(e.target.value))}
          >
            {CANONICAL_PORT_TYPE_NAMES.map((t) => (
              <option key={t} value={t}>
                {t === 'misc' ? '3:1 (misc)' : t}
              </option>
            ))}
          </select>
          {advanced && <select
            data-testid="editor-port-facing"
            aria-label="Port facing"
            className={styles.select}
            value={portFacing}
            onChange={(e) => onPortFacingChange(e.target.value as FacingName)}
          >
            {FACING_NAMES.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>}
        </div>
        <div className={styles.inlineRow}>
          <Button
            size="sm"
            variant="secondary"
            data-testid="editor-smart-ports"
            disabled={(map.landHexes ?? []).length === 0}
            onClick={onSmartPorts}
          >
            Smart-fill ports
          </Button>
          <Button
            size="sm"
            variant="ghost"
            data-testid="editor-clear-ports"
            disabled={(map.ports ?? []).length === 0}
            onClick={onClearPorts}
          >
            Clear ports
          </Button>
        </div>
        <p className={styles.hint}>
          Click a coast slot, or click a land hex and the editor picks the best open coast edge.
        </p>
      </div>

      {advanced && <details className={styles.settings}>
        <summary>Expansion settings</summary>
        <div className={styles.group}>
        <span className={styles.groupLabel}>Expansion</span>
        <div className={styles.profileGrid} role="radiogroup" aria-label="Expansion profile">
          {PROFILES.map((profile) => (
            <button
              key={profile.id}
              type="button"
              role="radio"
              aria-checked={activeProfile?.id === profile.id}
              data-testid={`editor-profile-${profile.id}`}
              className={`${styles.profile}${activeProfile?.id === profile.id ? ` ${styles.profileActive}` : ''}`}
              onClick={() => onPlayerCountsChange(profile.counts)}
            >
              <span className={styles.profileLabel}>{profile.label}</span>
              <span className={styles.profileCounts}>{profile.counts.join(', ')} players</span>
            </button>
          ))}
        </div>
        </div>
      </details>}

      {/* Metadata */}
      <div className={styles.group}>
        <span className={styles.groupLabel}>Map details</span>
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="editor-name">
            Name
          </label>
          <input
            id="editor-name"
            data-testid="editor-name"
            className={styles.input}
            type="text"
            value={map.name}
            placeholder="Map name"
            onChange={(e) => onNameChange(e.target.value)}
          />
        </div>
        <details className={styles.settings}>
          <summary>More map settings</summary>
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="editor-description">
            Description
          </label>
          <textarea
            id="editor-description"
            data-testid="editor-description"
            className={styles.textarea}
            style={{ minHeight: '4rem', whiteSpace: 'normal' }}
            value={map.description ?? ''}
            placeholder="Optional description"
            onChange={(e) => onDescriptionChange(e.target.value)}
          />
        </div>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>Player counts</span>
          <div className={styles.inlineRow} data-testid="editor-playercounts">
            {SUPPORTED_PLAYER_COUNTS.map((c) => (
              <label key={c} className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  data-testid={`editor-playercount-${c}`}
                  checked={map.playerCounts.includes(c)}
                  onChange={() => onTogglePlayerCount(c)}
                />
                {c}
              </label>
            ))}
          </div>
        </div>
        {advanced && <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            data-testid="editor-shuffle"
            checked={map.shuffle}
            onChange={(e) => onShuffleChange(e.target.checked)}
          />
          Shuffle hex types &amp; dice each game
        </label>}
        </details>
      </div>
    </Panel>
  );
}

/** Small line illustrations distinguish tools at a glance. */
function ToolIcon({ tool }: { tool: EditorTool }): JSX.Element {
  const paths: Record<string, string> = {
    hex: 'M 12 2 L 21 7 V 17 L 12 22 L 3 17 V 7 Z M 3 7 L 12 12 L 21 7',
    dice: 'M 5 3 H 19 Q 21 3 21 5 V 19 Q 21 21 19 21 H 5 Q 3 21 3 19 V 5 Q 3 3 5 3 Z M 7 7 h 1 M 12 12 h 1 M 16 17 h 1',
    erase: 'M 3 14 L 13 3 L 21 10 L 11 21 H 7 Z M 8 9 L 16 16 M 11 21 H 22',
    port: 'M 12 3 V 19 M 8 7 H 16 M 4 13 Q 5 20 12 21 Q 19 20 20 13 M 4 13 l 3 2 M 20 13 l -3 2 M 10 3 a 2 2 0 1 0 4 0 a 2 2 0 1 0 -4 0',
    robber: 'M 8 7 a 4 4 0 1 1 8 0 Q 16 10 14 12 Q 15 16 19 20 H 5 Q 9 16 10 12 Q 8 10 8 7 Z',
    pirate: 'M 2 16 Q 12 24 22 16 Z M 12 16 V 2 L 20 13 H 12 M 10 5 L 4 13 H 10',
    area: 'M 3 4 H 21 V 20 H 3 Z M 9 4 V 20 M 15 4 V 20 M 3 10 H 21 M 3 15 H 21',
  };
  return (
    <svg className={styles.toolIcon} viewBox="0 0 24 24" aria-hidden="true" fill="none"
      stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[tool] ?? ''} />
    </svg>
  );
}

/** Short usage hint per tool. */
function toolHint(tool: EditorTool): string {
  switch (tool) {
    case 'hex':
      return 'Choose a terrain tile below, then click or drag on the map to paint.';
    case 'erase':
      return 'Click or drag over a tile to remove it.';
    case 'dice':
      return 'Click a resource hex to set the selected dice number. Alt/right-click clears it.';
    case 'area':
      return 'Click a placed hex to assign it to the active land area.';
    case 'port':
      return 'Click a coast slot, or click a land hex for smart edge selection. Alt/right-click removes nearby ports.';
    case 'robber':
      return 'Click a hex to set/clear the robber start. Alt/right-click also clears.';
    case 'pirate':
      return 'Click a hex to set/clear the pirate start. Alt/right-click also clears.';
    default:
      return '';
  }
}

/** True when both player-count lists contain the same values in order. */
function sameCounts(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return a.every((value, i) => value === b[i]);
}

export default EditorPalette;
