import type { Team } from '../core/index.ts';

export interface Settings {
  team: Team;
  situation: number;
  /** Fast drops shadows and extra resolution, for a higher frame rate on weak GPUs. */
  graphics: 'full' | 'fast';
  help: boolean;
  /** Ball travel in mm for one mouse count at the reference DPI. */
  mouseMm: number;
  /** Mouse DPI, so the same hand movement stays the same at any DPI. */
  mouseDpi: number;
  /** Raw mouse movement, without the system's acceleration. */
  mouseRaw: boolean;
  /** Top of the ball-speed range, in m/s. */
  maxBallSpeed: number;
}

export const MOUSE_MM_MIN = 0.05;
export const MOUSE_MM_MAX = 1;
export const MOUSE_DPI_MIN = 100;
export const MOUSE_DPI_MAX = 16000;
export const MOUSE_DPI_DEFAULT = 800;

const KEY = 'pilkarzyk-settings';

const DEFAULTS: Settings = {
  team: 0,
  situation: 0,
  graphics: 'full',
  help: true,
  mouseMm: 0.25,
  mouseDpi: MOUSE_DPI_DEFAULT,
  mouseRaw: true,
  maxBallSpeed: 10,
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
    settings.mouseDpi = Math.min(
      MOUSE_DPI_MAX,
      Math.max(MOUSE_DPI_MIN, Math.round(settings.mouseDpi) || MOUSE_DPI_DEFAULT),
    );
    settings.maxBallSpeed = Math.min(20, Math.max(5, settings.maxBallSpeed || DEFAULTS.maxBallSpeed));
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
