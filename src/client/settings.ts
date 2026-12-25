import type { Team } from '../core/index.ts';

export interface Settings {
  team: Team;
  /** Rod travel in mm for one mouse count. */
  sensitivity: number;
}

export const SENSITIVITY_MIN = 0.05;
export const SENSITIVITY_MAX = 1;

const KEY = 'pilkarzyk-settings';

const DEFAULTS: Settings = {
  team: 0,
  sensitivity: 0.15,
};

function clampSensitivity(value: number): number {
  return Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, value));
}

/** Reads saved settings, leaving out what this version does not know or cannot use. */
export function parseSettings(text: string | null): Settings {
  try {
    const saved = JSON.parse(text ?? '{}') ?? {};
    const settings = { ...DEFAULTS };
    if (saved.team === 0 || saved.team === 1) settings.team = saved.team;
    const sensitivity = typeof saved.sensitivity === 'number' ? saved.sensitivity : saved.mouseMm;
    if (typeof sensitivity === 'number' && Number.isFinite(sensitivity)) {
      settings.sensitivity = clampSensitivity(sensitivity);
    }
    return settings;
  } catch {
    return { ...DEFAULTS };
  }
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage can be blocked; the settings then last until the page closes.
  }
}
