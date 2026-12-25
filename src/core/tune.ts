import {
  FREE_DAMPING,
  FREE_SLIDE_RESIST,
  FREE_SPIN_RESIST,
  HELD_DAMPING,
  HELD_SLIDE_RESIST,
  HELD_SPIN_RESIST,
} from './constants.ts';

/** Values the simulation reads. */
export interface Tune {
  /** Ball speed taken from the rod, divided by the rod speed. 1 is even. */
  mouseBall: number;
  /** Rod travel for one mouse count, in mm. Soft contact scales with this. */
  mouseMm: number;
  /** Top of the ball-speed range, in m/s. 20 is the unscaled physics world. */
  maxSpeed: number;
  /** How strongly a held row resists a slide from a hit, 0 to 1. */
  heldSlideResist: number;
  /** How strongly a held row resists a turn from a hit, 0 to 1. */
  heldSpinResist: number;
  /** How quickly a held row loses leftover motion, 0 to 1. */
  heldDamping: number;
  /** How strongly an unheld row resists a slide from a hit, 0 to 1. */
  freeSlideResist: number;
  /** How strongly an unheld row resists a turn from a hit, 0 to 1. */
  freeSpinResist: number;
  /** How quickly an unheld row loses leftover motion, 0 to 1. */
  freeDamping: number;
}

export const DEFAULT_TUNE: Tune = {
  mouseBall: 1,
  mouseMm: 0.15,
  maxSpeed: 20,
  heldSlideResist: HELD_SLIDE_RESIST,
  heldSpinResist: HELD_SPIN_RESIST,
  heldDamping: HELD_DAMPING,
  freeSlideResist: FREE_SLIDE_RESIST,
  freeSpinResist: FREE_SPIN_RESIST,
  freeDamping: FREE_DAMPING,
};

export const MOUSE_MM_MIN = 0.05;
export const MOUSE_MM_MAX = 1;

export const MAX_SPEED_MIN = 5;
export const MAX_SPEED_MAX = 20;
export const HOLD_PARAM_MIN = 0;
export const HOLD_PARAM_MAX = 1;

const HOLD_KEYS = [
  'heldSlideResist',
  'heldSpinResist',
  'heldDamping',
  'freeSlideResist',
  'freeSpinResist',
  'freeDamping',
] as const;

let current: Tune = { ...DEFAULT_TUNE };

export function getTune(): Tune {
  return current;
}

export function setTune(next: Partial<Tune>): Tune {
  current = { ...current, ...next };
  if (!Number.isFinite(current.maxSpeed)) current.maxSpeed = DEFAULT_TUNE.maxSpeed;
  current.maxSpeed = Math.min(MAX_SPEED_MAX, Math.max(MAX_SPEED_MIN, current.maxSpeed));
  if (!Number.isFinite(current.mouseMm)) current.mouseMm = DEFAULT_TUNE.mouseMm;
  current.mouseMm = Math.min(MOUSE_MM_MAX, Math.max(MOUSE_MM_MIN, current.mouseMm));
  for (const key of HOLD_KEYS) {
    if (!Number.isFinite(current[key])) current[key] = DEFAULT_TUNE[key];
    current[key] = Math.min(HOLD_PARAM_MAX, Math.max(HOLD_PARAM_MIN, current[key]));
  }
  return current;
}

export function resetTune(): Tune {
  current = { ...DEFAULT_TUNE };
  return current;
}

export function readTune(value: unknown): Tune | null {
  if (typeof value !== 'object' || value === null) return null;
  const source = value as Record<string, unknown>;
  const mouseBall = source.mouseBall;
  if (typeof mouseBall !== 'number' || !Number.isFinite(mouseBall)) return null;
  const maxSpeed = source.maxSpeed;
  if (maxSpeed !== undefined && (typeof maxSpeed !== 'number' || !Number.isFinite(maxSpeed))) {
    return null;
  }
  const mouseMm = source.mouseMm;
  if (mouseMm !== undefined && (typeof mouseMm !== 'number' || !Number.isFinite(mouseMm))) {
    return null;
  }
  const hold = { ...DEFAULT_TUNE };
  for (const key of HOLD_KEYS) {
    const value = source[key];
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    hold[key] = value;
  }
  return {
    mouseBall,
    mouseMm: typeof mouseMm === 'number' ? mouseMm : DEFAULT_TUNE.mouseMm,
    maxSpeed: typeof maxSpeed === 'number' ? maxSpeed : DEFAULT_TUNE.maxSpeed,
    heldSlideResist: hold.heldSlideResist,
    heldSpinResist: hold.heldSpinResist,
    heldDamping: hold.heldDamping,
    freeSlideResist: hold.freeSlideResist,
    freeSpinResist: hold.freeSpinResist,
    freeDamping: hold.freeDamping,
  };
}
