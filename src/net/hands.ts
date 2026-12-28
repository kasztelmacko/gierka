import { schema, type SchemaType, t } from '@colyseus/schema';
import { I, SLIDE_INPUT_ONE, TEAM_RODS, type TickInput } from '../core/index.ts';
import type { Seat } from './seats.ts';
import { STEPS } from './world.ts';

const SLOTS = 4;
const places = Array.from({ length: STEPS * SLOTS }, (_, i) => i);
const names = (word: string) => places.map((i) => `${word}${i}`);
const SLIDES = names('slide');
const TURNS = names('turn');
const HOLDS = Array.from({ length: STEPS }, (_, i) => `hold${i}`);

const int16s = (fields: readonly string[]) => Object.fromEntries(fields.map((name) => [name, t.int16()]));

/**
 * What a player's hands do in one message: slide and turn of their four rows for each step, and
 * which rows they hold, one bit each. Only what changed since the last message is sent.
 */
export const HandsInput = schema(
  { ...int16s(SLIDES), ...int16s(TURNS), ...Object.fromEntries(HOLDS.map((name) => [name, t.uint8()])) },
  'HandsInput',
);
export type HandsInput = SchemaType<typeof HandsInput>;
type Fields = Record<string, number>;

/** Writes one step of a team's rows into a message. */
export function packStep(input: TickInput, { team, slots }: Seat, step: number, message: HandsInput): void {
  const out = message as unknown as Fields;
  let hold = 0;
  for (let slot = 0; slot < SLOTS; slot++) {
    const at = TEAM_RODS[team][slot] * I.size;
    const mine = slots.includes(slot);
    out[SLIDES[step * SLOTS + slot]] = mine ? input[at + I.slide] : 0;
    out[TURNS[step * SLOTS + slot]] = mine ? input[at + I.spin] : 0;
    if (mine && input[at + I.hold]) hold |= 1 << slot;
  }
  out[HOLDS[step]] = hold;
}

/** Adds one step of a message to the input. Rows that do not belong to the seat are left alone. */
export function unpackStep(message: object, step: number, { team, slots }: Seat, input: TickInput): void {
  const from = message as Fields;
  for (const slot of slots) {
    const at = TEAM_RODS[team][slot] * I.size;
    const slide = input[at + I.slide] + from[SLIDES[step * SLOTS + slot]];
    const turn = input[at + I.spin] + from[TURNS[step * SLOTS + slot]];
    input[at + I.slide] = Math.max(-SLIDE_INPUT_ONE, Math.min(SLIDE_INPUT_ONE, slide));
    input[at + I.spin] = Math.max(-32767, Math.min(32767, turn));
    input[at + I.hold] = (from[HOLDS[step]] >> slot) & 1;
  }
}

/** The rows of a seat stand still. They stay held if they were in the last step. */
export function restRows(input: TickInput, { team, slots }: Seat, last: TickInput | null): void {
  for (const slot of slots) {
    const at = TEAM_RODS[team][slot] * I.size;
    const hold = last ? last[at + I.hold] : 0;
    input.fill(0, at, at + I.size);
    input[at + I.hold] = hold;
  }
}

export const clearRows = (input: TickInput, seat: Seat): void => restRows(input, seat, null);
