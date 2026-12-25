import { ROD_COUNT, SLIDE_INPUT_ONE } from './constants.ts';

/**
 * One tick of input: three 16-bit integers per rod. Commands address rods, not
 * keys, so the simulation knows nothing about the controls, and with several
 * players each one simply sends the commands of the rods they own.
 */
export type TickInput = Int16Array;

export const I = {
  /** Share of full slide speed towards +y, in steps of 1/SLIDE_INPUT_ONE. */
  slide: 0,
  /** Rod rotation this tick, 1/65536 turn. Positive swings the feet towards +x. */
  spin: 1,
  /** 1 while the rod is held. A free rod keeps the motion a hit gave it. */
  hold: 2,
  size: 3,
} as const;

export const INPUT_SIZE = ROD_COUNT * I.size;

export const createInput = (): TickInput => new Int16Array(INPUT_SIZE);

export function isValidInputEntry(index: number, value: number): boolean {
  if (!Number.isInteger(index) || index < 0 || index >= INPUT_SIZE) return false;
  if (!Number.isInteger(value)) return false;
  const field = index % I.size;
  if (field === I.slide) return Math.abs(value) <= SLIDE_INPUT_ONE;
  if (field === I.hold) return value === 0 || value === 1;
  return value >= -32768 && value <= 32767;
}
