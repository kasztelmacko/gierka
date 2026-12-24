/** Values the simulation reads. */
export interface Tune {
  /** Ball speed taken from the rod, divided by the rod speed. 1 is even. */
  mouseBall: number;
  /** Rod travel for one mouse count, in mm. Soft contact scales with this. */
  mouseMm: number;
  /** Top of the ball-speed range, in m/s. 20 is the unscaled physics world. */
  maxSpeed: number;
}

export const DEFAULT_TUNE: Tune = {
  mouseBall: 1,
  mouseMm: 0.15,
  maxSpeed: 20,
};

export const MOUSE_MM_MIN = 0.05;
export const MOUSE_MM_MAX = 1;

export const MAX_SPEED_MIN = 5;
export const MAX_SPEED_MAX = 20;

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
  return {
    mouseBall,
    mouseMm: typeof mouseMm === 'number' ? mouseMm : DEFAULT_TUNE.mouseMm,
    maxSpeed: typeof maxSpeed === 'number' ? maxSpeed : DEFAULT_TUNE.maxSpeed,
  };
}
