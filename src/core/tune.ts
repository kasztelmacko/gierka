import { ROD_MAX_SPIN, TICK_RATE } from './constants.ts';

const perTick = (v: number) => v / TICK_RATE;
const perTick2 = (a: number) => a / (TICK_RATE * TICK_RATE);

/** Values the simulation reads. Speeds are stored per tick, as the rest of the core uses. */
export interface Tune {
  /** Ball speed taken from the rod, divided by the rod speed. 1 is even. */
  mouseBall: number;
  ballMaxSpeed: number;
  /** Trap speed as a share of ball pace. Below this a foot catches the ball. */
  trapRatio: number;
  /** Closing speed, as a share of ball pace, that lifts a held rod. */
  liftRatio: number;
  /** How hard a fast block kicks the held rod up. */
  lift: number;
  heldBounce: number;
  freeBounce: number;
  heldSpeedKeep: number;
  freeSpeedKeep: number;
  footGrip: number;
  rollFriction: number;
  rollDrag: number;
  wallBounce: number;
  wallSpeedKeep: number;
  slideMax: number;
  rodMaxSpin: number;
  rodFollow: number;
}

export const DEFAULT_TUNE: Tune = {
  mouseBall: 1,
  ballMaxSpeed: perTick(20000),
  trapRatio: 0.01,
  liftRatio: 0.08,
  lift: 1.2,
  heldBounce: 0.45,
  freeBounce: 0.12,
  heldSpeedKeep: 0.9,
  freeSpeedKeep: 0.28,
  footGrip: 0.4,
  rollFriction: perTick2(130),
  rollDrag: 0.25 / TICK_RATE,
  wallBounce: 0.7,
  wallSpeedKeep: 0.94,
  slideMax: perTick(1000),
  rodMaxSpin: ROD_MAX_SPIN,
  rodFollow: 0.4,
};

let current: Tune = { ...DEFAULT_TUNE };

export function getTune(): Tune {
  return current;
}

export function setTune(next: Partial<Tune>): Tune {
  current = { ...current, ...next };
  return current;
}

export function resetTune(): Tune {
  current = { ...DEFAULT_TUNE };
  return current;
}

export function readTune(value: unknown): Tune | null {
  if (typeof value !== 'object' || value === null) return null;
  const source = value as Record<string, unknown>;
  const tune = { ...DEFAULT_TUNE };
  for (const key of Object.keys(DEFAULT_TUNE) as (keyof Tune)[]) {
    const n = source[key];
    if (typeof n !== 'number' || !Number.isFinite(n)) return null;
    tune[key] = n;
  }
  return tune;
}
