import { ROD_MAX_SPIN, TICK_RATE } from './constants.ts';

const perTick = (v: number) => v / TICK_RATE;
const perTick2 = (a: number) => a / (TICK_RATE * TICK_RATE);

/** Values the simulation reads. Speeds are stored per tick, as the rest of the core uses. */
export interface Tune {
  /** 0 lets the ball leave the foot, 1 holds it to the foot's speed. */
  stickiness: number;
  ballMaxSpeed: number;
  /** Speed kept when the ball hits a foot or a wall. 1 keeps the current bounce only. */
  hitSpeedKeep: number;
  /** Ball speed taken from the rod, divided by the rod speed. 1 is even. */
  mouseBall: number;
  footBounce: number;
  footGrip: number;
  trapSpeed: number;
  rollFriction: number;
  rollDrag: number;
  wallBounce: number;
  wallSpeedKeep: number;
  slideMax: number;
  rodMaxSpin: number;
  rodFollow: number;
}

export const DEFAULT_TUNE: Tune = {
  stickiness: 0,
  ballMaxSpeed: perTick(20000),
  hitSpeedKeep: 1,
  mouseBall: 1,
  footBounce: 0.35,
  footGrip: 0.4,
  trapSpeed: perTick(200),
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
