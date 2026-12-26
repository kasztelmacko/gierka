/** Foot travel in mm for one mouse count at sensitivity 0.5. */
const USUAL = 0.15;
/** Sensitivity 1 moves the foot this many times as far, and 0 as much less. */
const RANGE = 4;

/**
 * Foot travel in mm for one mouse count. Each step of the slider changes it by the same
 * factor, so the slow end is as easy to tune as the fast one. 0.25 more doubles it.
 */
export function mmPerCount(sensitivity: number): number {
  return USUAL * RANGE ** (2 * sensitivity - 1);
}

/** The inverse of mmPerCount. */
export function sensitivityFor(mm: number): number {
  return 0.5 + Math.log(mm / USUAL) / Math.log(RANGE) / 2;
}
