import { team_1, team_2, type Team } from '../core/index.ts';

export interface Settings {
  team: Team;
  /** From 0, slow and precise, to 1, fast. */
  mouseSensitivity: number;
  /** Figure colour of each team: two different `TEAM_PALETTE` values. */
  colors: [string, string];
}

/** Foot travel in mm for one mouse count at sensitivity 0 and at 1. */
const SLOWEST = 0.015;
const FASTEST = 1.5;

/**
 * Foot travel in mm for one mouse count. Each step of the slider changes it by the same
 * factor, so the slow end is as easy to tune as the fast one. 0.15 more doubles it.
 */
export function mmPerCount(sensitivity: number): number {
  return SLOWEST * (FASTEST / SLOWEST) ** sensitivity;
}

/** The sensitivity that comes closest to a foot travel per mouse count. */
function sensitivityFor(mm: number): number {
  return readSensitivity(Math.log(mm / SLOWEST) / Math.log(FASTEST / SLOWEST));
}

/** The only colours a team can have. */
export const TEAM_PALETTE = [
  { name: 'Dark amaranth', hex: '#881b34' },
  { name: 'Bubblegum pink', hex: '#ef476f' },
  { name: 'Golden pollen', hex: '#ffd166' },
  { name: 'Vanilla custard', hex: '#f8e9b5' },
  { name: 'Golden sand', hex: '#e0d26e' },
  { name: 'Pale amber', hex: '#c1d375' },
  { name: 'Moss green', hex: '#83d483' },
  { name: 'Emerald', hex: '#06d6a0' },
  { name: 'Ocean blue', hex: '#118ab2' },
  { name: 'Dark teal', hex: '#073b4c' },
] as const;

/** Ocean blue against bubblegum pink. The golden colours look like the marker of the picked rod. */
export const DEFAULT_TEAM_COLORS: [string, string] = ['#118ab2', '#ef476f'];

const KEY = 'pilkarzyk-settings';

const DEFAULTS: Settings = {
  team: team_1,
  mouseSensitivity: 0.5,
  colors: [...DEFAULT_TEAM_COLORS],
};

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** Within 0 to 1, in the slider's steps of 0.01. */
export function readSensitivity(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;
}

function paletteColor(value: unknown): string | null {
  return TEAM_PALETTE.find(({ hex }) => hex === value)?.hex ?? null;
}

/** Colours outside the palette, which earlier versions allowed, become the default. */
function readColors(saved: unknown): [string, string] {
  if (!Array.isArray(saved)) return [...DEFAULT_TEAM_COLORS];
  const colors: [string, string] = [
    paletteColor(saved[0]) ?? DEFAULT_TEAM_COLORS[0],
    paletteColor(saved[1]) ?? DEFAULT_TEAM_COLORS[1],
  ];
  return colors[0] === colors[1] ? [...DEFAULT_TEAM_COLORS] : colors;
}

/** Reads saved settings, leaving out what this version does not know or cannot use. */
export function parseSettings(text: string | null): Settings {
  try {
    const saved = JSON.parse(text ?? '{}') ?? {};
    const settings: Settings = { ...DEFAULTS, colors: [...DEFAULT_TEAM_COLORS] };
    if (saved.team === team_1 || saved.team === team_2) settings.team = saved.team;
    // Earlier versions saved mm of foot travel per mouse count.
    const perCount = isNumber(saved.sensitivity) ? saved.sensitivity : saved.mouseMm;
    if (isNumber(saved.mouseSensitivity)) {
      settings.mouseSensitivity = readSensitivity(saved.mouseSensitivity);
    } else if (isNumber(saved.mouseRatio) && saved.mouseRatio > 0) {
      // Or cm of movement of an 800 DPI mouse for 1 cm of foot travel.
      settings.mouseSensitivity = sensitivityFor(25.4 / 800 / saved.mouseRatio);
    } else if (isNumber(perCount) && perCount > 0) {
      settings.mouseSensitivity = sensitivityFor(perCount);
    }
    settings.colors = readColors(saved.colors);
    return settings;
  } catch {
    return { ...DEFAULTS, colors: [...DEFAULT_TEAM_COLORS] };
  }
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return { ...DEFAULTS, colors: [...DEFAULT_TEAM_COLORS] };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage can be blocked; the settings then last until the page closes.
  }
}
