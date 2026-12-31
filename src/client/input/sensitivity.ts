import { CONFIG } from '../../config.ts';

const { travelPerCount, sensitivityRange } = CONFIG.mouse;

/**
 * Foot travel in mm for one mouse count. Each step of the slider changes it by the same
 * factor, so the slow end is as easy to tune as the fast one. With a range of 4, 0.25 more doubles it.
 */
export function mmPerCount(sensitivity: number): number {
  return travelPerCount * sensitivityRange ** (2 * sensitivity - 1);
}
