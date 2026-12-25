import { team_1, team_2, type Team } from '../core/index.ts';

export interface Settings {
  team: Team;
  /** Rod travel in mm for one mouse count. */
  sensitivity: number;
  /** Figure colour of each team, as `#rrggbb`. */
  colors: [string, string];
}

export const SENSITIVITY_MIN = 0.05;
export const SENSITIVITY_MAX = 1;
export const DEFAULT_TEAM_COLORS: [string, string] = ['#17181b', '#7df02a'];

const KEY = 'pilkarzyk-settings';
const HEX = /^#[0-9a-fA-F]{6}$/;

const DEFAULTS: Settings = {
  team: team_1,
  sensitivity: 0.15,
  colors: [...DEFAULT_TEAM_COLORS],
};

function clampSensitivity(value: number): number {
  return Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, value));
}

export function parseHexColor(value: unknown): string | null {
  return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : null;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const n = Number.parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const channel = (value: number) =>
    Math.min(255, Math.max(0, Math.round(value))).toString(16).padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

function readColors(saved: unknown): [string, string] {
  const colors: [string, string] = [...DEFAULT_TEAM_COLORS];
  if (!Array.isArray(saved)) return colors;
  for (const team of [0, 1] as const) {
    const color = parseHexColor(saved[team]);
    if (color) colors[team] = color;
  }
  return colors;
}

/** Reads saved settings, leaving out what this version does not know or cannot use. */
export function parseSettings(text: string | null): Settings {
  try {
    const saved = JSON.parse(text ?? '{}') ?? {};
    const settings: Settings = { ...DEFAULTS, colors: [...DEFAULT_TEAM_COLORS] };
    if (saved.team === team_1 || saved.team === team_2) settings.team = saved.team;
    const sensitivity = typeof saved.sensitivity === 'number' ? saved.sensitivity : saved.mouseMm;
    if (typeof sensitivity === 'number' && Number.isFinite(sensitivity)) {
      settings.sensitivity = clampSensitivity(sensitivity);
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
