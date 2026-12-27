import { useEffect, useId, useState } from 'react';

import { AppearancePanel } from '../components/AppearancePanel';
import { Button, Dialog } from '../components';
import {
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
  useSettingsStore,
} from '../store/settingsStore';
import type {
  ColorBlindMode,
  RenderQuality,
  ThemeMode,
} from '../store/settingsStore';
import { useUiStore } from '../store/uiStore';
import { useLocalArt } from '../theme/art';
import { playSound } from '../util/sound';
import styles from './SettingsScreen.module.css';

const THEME_OPTIONS: ReadonlyArray<{ value: ThemeMode; label: string }> = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const COLORBLIND_OPTIONS: ReadonlyArray<{
  value: ColorBlindMode;
  label: string;
}> = [
  { value: 'none', label: 'None' },
  { value: 'deuteranopia', label: 'Deuteranopia (red-green)' },
  { value: 'protanopia', label: 'Protanopia (red-green)' },
  { value: 'tritanopia', label: 'Tritanopia (blue-yellow)' },
];

const QUALITY_OPTIONS: ReadonlyArray<{ value: RenderQuality; label: string }> =
  [
    { value: 'high', label: 'High (shadows + animation)' },
    { value: 'low', label: 'Low (faster, flat)' },
  ];

/**
 * Settings panel (Phase 4): theme, color-blind palette, sound, board rendering
 * quality, and font scale. Each control is bound to {@link useSettingsStore},
 * which persists the choice and applies the real document-level effect. Self-
 * hides when {@code settingsOpen} is false.
 */
export function SettingsScreen(): JSX.Element | null {
  const open = useUiStore((s) => s.settingsOpen);
  const setOpen = useUiStore((s) => s.setSettingsOpen);

  const [appearance, setAppearance] = useState(false);
  useEffect(() => {
    if (!open) setAppearance(false);
  }, [open]);

  const theme = useSettingsStore((s) => s.theme);
  const colorBlindMode = useSettingsStore((s) => s.colorBlindMode);
  const soundEnabled = useSettingsStore((s) => s.soundEnabled);
  const soundVolume = useSettingsStore((s) => s.soundVolume);
  const renderQuality = useSettingsStore((s) => s.renderQuality);
  const fontScale = useSettingsStore((s) => s.fontScale);

  const setTheme = useSettingsStore((s) => s.setTheme);
  const setColorBlindMode = useSettingsStore((s) => s.setColorBlindMode);
  const setSoundEnabled = useSettingsStore((s) => s.setSoundEnabled);
  const setSoundVolume = useSettingsStore((s) => s.setSoundVolume);
  const setRenderQuality = useSettingsStore((s) => s.setRenderQuality);
  const setFontScale = useSettingsStore((s) => s.setFontScale);
  const reset = useSettingsStore((s) => s.reset);

  const themeId = useId();
  const cbId = useId();
  const soundToggleId = useId();
  const volumeId = useId();
  const qualityId = useId();
  const fontId = useId();

  if (!open) {
    return null; // <--- Early return: settings closed ---
  }

  if (appearance) {
    return (
      <Dialog
        key="appearance"
        open
        title="Appearance"
        onClose={() => setOpen(false)}
        footer={<Button variant="secondary" onClick={() => setAppearance(false)}>Back to settings</Button>}
      >
        <AppearancePanel />
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      title="Settings"
      onClose={() => setOpen(false)}
      footer={
        <div className={styles.footerActions}>
          <Button
            variant="ghost"
            size="sm"
            data-testid="settings-reset"
            onClick={() => {
              reset();
              useLocalArt.getState().setArt('nouveau', 'nouveau');
            }}
          >
            Reset to defaults
          </Button>
        </div>
      }
    >
      <div className={styles.body} data-testid="settings-body">
        <Button
          variant="secondary"
          className={styles.appearance}
          onClick={() => setAppearance(true)}
          data-testid="settings-appearance"
          leadingIcon={
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M12 1 22 6.5v11L12 23 2 17.5v-11Z M2 17l6-8 6 8 4-5 4 5" />
              <circle cx="15" cy="8" r="2" />
            </svg>
          }
        >
          Appearance
        </Button>

        {/* ---- Theme --------------------------------------------------- */}
        <div className={styles.field}>
          <label className={styles.label} htmlFor={themeId}>
            Theme
          </label>
          <select
            id={themeId}
            className={styles.select}
            data-testid="settings-theme"
            value={theme}
            onChange={(e) => setTheme(e.target.value as ThemeMode)}
          >
            {THEME_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        {/* ---- Color-blind palette ------------------------------------- */}
        <div className={styles.field}>
          <label className={styles.label} htmlFor={cbId}>
            Color-blind palette
          </label>
          <select
            id={cbId}
            className={styles.select}
            data-testid="settings-colorblind"
            value={colorBlindMode}
            onChange={(e) =>
              setColorBlindMode(e.target.value as ColorBlindMode)
            }
          >
            {COLORBLIND_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <span className={styles.hint}>
            Choose colors that make players and resources easier to tell apart.
          </span>
        </div>

        {/* ---- Sound --------------------------------------------------- */}
        <div className={styles.field} data-testid="settings-sound">
          <span className={styles.label}>Sound</span>
          <div className={styles.inline}>
            <label className={styles.toggle} htmlFor={soundToggleId}>
              <input
                id={soundToggleId}
                type="checkbox"
                aria-label="Sound"
                data-testid="settings-sound-toggle"
                checked={soundEnabled}
                onChange={(e) => {
                  setSoundEnabled(e.target.checked);
                  if (e.target.checked) {
                    // Audible confirmation that sound is back on.
                    playSound('click');
                  }
                }}
              />
              <span>{soundEnabled ? 'On' : 'Off'}</span>
            </label>
          </div>
          <div className={styles.inline}>
            <label className={styles.hint} htmlFor={volumeId}>
              Volume
            </label>
            <input
              id={volumeId}
              className={styles.slider}
              type="range"
              data-testid="settings-sound-volume"
              min={0}
              max={1}
              step={0.05}
              value={soundVolume}
              disabled={!soundEnabled}
              onChange={(e) => setSoundVolume(e.target.valueAsNumber)}
            />
            <span className={styles.value}>
              {Math.round(soundVolume * 100)}%
            </span>
          </div>
        </div>

        {/* ---- Rendering quality --------------------------------------- */}
        <div className={styles.field}>
          <label className={styles.label} htmlFor={qualityId}>
            Rendering quality
          </label>
          <select
            id={qualityId}
            className={styles.select}
            data-testid="settings-quality"
            value={renderQuality}
            onChange={(e) => setRenderQuality(e.target.value as RenderQuality)}
          >
            {QUALITY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        {/* ---- Font scale ---------------------------------------------- */}
        <div className={styles.field}>
          <label className={styles.label} htmlFor={fontId}>
            Font size
          </label>
          <div className={styles.inline}>
            <input
              id={fontId}
              className={styles.slider}
              type="range"
              data-testid="settings-fontscale"
              min={FONT_SCALE_MIN}
              max={FONT_SCALE_MAX}
              step={0.05}
              value={fontScale}
              onChange={(e) => setFontScale(e.target.valueAsNumber)}
            />
            <span className={styles.value}>
              {Math.round(fontScale * 100)}%
            </span>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
