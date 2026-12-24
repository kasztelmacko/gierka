import type { Team } from '../core/index.ts';

export interface Settings {
  team: Team;
  situation: number;
  /** Fast drops shadows and extra resolution, for a higher frame rate on weak GPUs. */
  graphics: 'full' | 'fast';
  help: boolean;
  /** Ball travel in mm for one mouse count, the same up-down and left-right. */
  mouseMm: number;
  /** Raw mouse movement, without the system's acceleration. */
  mouseRaw: boolean;
}

export const MOUSE_MM_MIN = 0.05;
export const MOUSE_MM_MAX = 1;

const KEY = 'pilkarzyk-settings';

const DEFAULTS: Settings = {
  team: 0,
  situation: 0,
  graphics: 'full',
  help: true,
  mouseMm: 0.25,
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
    const settings = { ...DEFAULTS, ...Object.fromEntries(usable) };
    settings.mouseMm = Math.min(MOUSE_MM_MAX, Math.max(MOUSE_MM_MIN, settings.mouseMm));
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
