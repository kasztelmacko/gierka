import type { OpponentMode, Team } from '../core/index.ts';

export interface Settings {
  team: Team;
  opponent: OpponentMode;
  situation: number;
  /** Rod rotation in degrees per mouse count. */
  sensitivity: number;
  replaySpeed: number;
  /** Fast drops shadows and extra resolution, for a higher frame rate on weak GPUs. */
  graphics: 'full' | 'fast';
  help: boolean;
  /** Rod slide in mm per mouse count. */
  slideSpeed: number;
  /** Raw mouse movement, without the system's acceleration. */
  mouseRaw: boolean;
}

export const SLIDE_SPEED_MIN = 0.05;
export const SLIDE_SPEED_MAX = 1;

export const SENSITIVITY_MIN = 0.02;
export const SENSITIVITY_MAX = 0.6;

const KEY = 'pilkarzyk-settings';

const DEFAULTS: Settings = {
  team: 0,
  opponent: 'still',
  situation: 0,
  sensitivity: 0.18,
  replaySpeed: 0.25,
  graphics: 'full',
  help: true,
  slideSpeed: 0.25,
  mouseRaw: true,
};

/** Reads saved settings, leaving out what this version does not know or cannot use. */
export function parseSettings(text: string | null): Settings {
  try {
    const saved = Object.entries(JSON.parse(text ?? '{}') ?? {});
    const usable = saved.filter(
      ([key, value]) =>
        Object.hasOwn(DEFAULTS, key) && typeof value === typeof DEFAULTS[key as keyof Settings],
    );
    return { ...DEFAULTS, ...Object.fromEntries(usable) };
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
