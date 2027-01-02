import { readLook, type TableLook } from '../../net/look.ts';
import { NAME_LENGTH } from '../../net/seats.ts';
import { type Keys, KEYS_VERSION, moveOldKeys, readKeys } from './keybinds.ts';
import { COLOR_LIST } from '../../net/palette.ts';
import { SOUND_GROUPS, type Volumes } from '../sound/volumes.ts';
import { readHeight, USUAL_HEIGHT } from './player-height.ts';
import { type Presets, readPresets } from './presets.ts';
import { readRowColors, type RowColors } from './row-colors.ts';

/** The look is that of the rooms this player opens. */
export interface Settings extends TableLook {
  /** What friends see in an online room. Empty for the usual "Player 1". */
  name: string;
  /** From 0, slow and precise, to 1, fast. */
  mouseSensitivity: number;
  volume: Volumes;
  /** How strong the marks that the ball leaves are, from 0 for none to 1. */
  marks: number;
  /** How tall the player at the table is, in cm. Sets the height of the camera. */
  playerHeight: number;
  /** For the two rows in this player's hands. Nobody else sees them. */
  rowColors: RowColors;
  /** The key of each action. */
  keys: Keys;
  /** The rows that the two preset keys pick. */
  presets: Presets;
}

const KEY = 'pilkarzyk-settings';

/** Saved with the colours, to notice that the palette has changed since. */
const PALETTE_NOW = COLOR_LIST.map(({ hex }) => hex).join(' ');

/** Within 0 to 1, in the steps of 0.01 that the sliders for the mouse and the volume have. */
export function readShare(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;
}

function readVolumes(saved: unknown): Volumes {
  const volumes = (saved ?? {}) as Record<string, unknown>;
  const read = (volume: unknown) => (Number.isFinite(volume) ? readShare(volume as number) : 0.8);
  return Object.fromEntries(SOUND_GROUPS.map((group) => [group, read(volumes[group])])) as Volumes;
}

/**
 * Reads saved settings, leaving out what this version does not know or cannot use. All colours go
 * back to the defaults if the palette has changed.
 */
export function parseSettings(text: string | null): Settings {
  let saved: Record<string, unknown> = {};
  try {
    saved = JSON.parse(text ?? '{}') ?? {};
  } catch {
    // Broken text; the defaults stay.
  }
  const { name, mouseSensitivity, volume, marks, playerHeight, rowColors, keys, keysVersion, presets, ball, arena, spinFoul, rowLimit, palette } = saved;
  return {
    ...readLook(palette === PALETTE_NOW ? saved : { ball, arena, spinFoul, rowLimit }),
    name: typeof name === 'string' ? name.slice(0, NAME_LENGTH) : '',
    mouseSensitivity: Number.isFinite(mouseSensitivity) ? readShare(mouseSensitivity as number) : 0.5,
    volume: readVolumes(volume),
    marks: Number.isFinite(marks) ? readShare(marks as number) : 0.5,
    playerHeight: Number.isFinite(playerHeight) ? readHeight(playerHeight as number) : USUAL_HEIGHT,
    rowColors: readRowColors(rowColors),
    keys: readKeys(keysVersion === KEYS_VERSION ? keys : moveOldKeys(keys)),
    presets: readPresets(presets),
  };
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return parseSettings(null);
  }
}

/** The text that `parseSettings` reads. */
export function writeSettings(settings: Settings): string {
  return JSON.stringify({ ...settings, palette: PALETTE_NOW, keysVersion: KEYS_VERSION });
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, writeSettings(settings));
  } catch {
    // Storage can be blocked; the settings then last until the page closes.
  }
}
