import type { InputEvent } from './queue.ts';

/** Foot travel in mm for one mouse count of a quick movement, whatever the sensitivity. */
export const MM_PER_COUNT = 0.15;
/** Sensitivity 1 moves the foot this many times as far in slow movements, and 0 as much less. */
const RANGE = 3;
/**
 * Hand speeds, given as the foot speed in mm per ms at sensitivity 0.5. Up to the first one
 * sensitivity counts in full, and from the second one on it does not count.
 */
const SLOW = 0.2;
const QUICK = 1.2;

/**
 * How many times as far a movement goes as at sensitivity 0.5. Sensitivity is for placing
 * the ball. Were it to count for quick movements too, a higher one would shoot harder. In
 * between it fades out so gradually that a quicker hand always means a quicker foot.
 */
export function travelShare(sensitivity: number, countsPerMs: number): number {
  const place = Math.log((countsPerMs * MM_PER_COUNT) / SLOW) / Math.log(QUICK / SLOW);
  const quick = Math.min(1, Math.max(0, place));
  const fade = 1 - quick * quick * (3 - 2 * quick);
  return RANGE ** ((2 * sensitivity - 1) * fade);
}

export function withSensitivity(event: InputEvent, sensitivity: number): InputEvent {
  if (event.type !== 'move') return event;
  const share = travelShare(sensitivity, event.speed ?? 0);
  return { ...event, dx: event.dx * share, dy: event.dy * share };
}

/** The sensitivity whose slow movements come closest to a foot travel per mouse count. */
export function sensitivityFor(mm: number): number {
  return 0.5 + Math.log(mm / MM_PER_COUNT) / Math.log(RANGE) / 2;
}
