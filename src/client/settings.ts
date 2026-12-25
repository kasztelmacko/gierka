import {
  FREE_DAMPING,
  FREE_SLIDE_RESIST,
  FREE_SPIN_RESIST,
  HELD_DAMPING,
  HELD_SLIDE_RESIST,
  HELD_SPIN_RESIST,
  HOLD_PARAM_MAX,
  HOLD_PARAM_MIN,
  type Team,
} from '../core/index.ts';

export interface Settings {
  team: Team;
  help: boolean;
  /** Ball travel in mm for one mouse count at the reference DPI. */
  mouseMm: number;
  /** Mouse DPI, so the same hand movement stays the same at any DPI. */
  mouseDpi: number;
  /** Top of the ball-speed range, in m/s. */
  maxBallSpeed: number;
  /** Whether the enemy row is held. */
  enemyHeld: boolean;
  heldSlideResist: number;
  heldSpinResist: number;
  heldDamping: number;
  freeSlideResist: number;
  freeSpinResist: number;
  freeDamping: number;
}

export const MOUSE_MM_MIN = 0.05;
export const MOUSE_MM_MAX = 1;
export const MOUSE_DPI_MIN = 100;
export const MOUSE_DPI_MAX = 16000;
export const MOUSE_DPI_DEFAULT = 800;

const KEY = 'pilkarzyk-settings';

const DEFAULTS: Settings = {
  team: 0,
  help: true,
  mouseMm: 0.15,
  mouseDpi: MOUSE_DPI_DEFAULT,
  maxBallSpeed: 10,
  enemyHeld: true,
  heldSlideResist: HELD_SLIDE_RESIST,
  heldSpinResist: HELD_SPIN_RESIST,
  heldDamping: HELD_DAMPING,
  freeSlideResist: FREE_SLIDE_RESIST,
  freeSpinResist: FREE_SPIN_RESIST,
  freeDamping: FREE_DAMPING,
};

const HOLD_KEYS = [
  'heldSlideResist',
  'heldSpinResist',
  'heldDamping',
  'freeSlideResist',
  'freeSpinResist',
  'freeDamping',
] as const;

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
    for (const key of HOLD_KEYS) {
      const value = settings[key];
      settings[key] = Number.isFinite(value)
        ? Math.min(HOLD_PARAM_MAX, Math.max(HOLD_PARAM_MIN, value))
        : DEFAULTS[key];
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
