/** Values the simulation reads. */
export interface Tune {
  /** Ball speed taken from the rod, divided by the rod speed. 1 is even. */
  mouseBall: number;
}

export const DEFAULT_TUNE: Tune = {
  mouseBall: 1,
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
  const mouseBall = source.mouseBall;
  if (typeof mouseBall !== 'number' || !Number.isFinite(mouseBall)) return null;
  return { mouseBall };
}
