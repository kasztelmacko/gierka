import { RODS } from './constants.ts';
import type { Layout } from './state.ts';

/** Ball centre this far in front of the black attack sits just clear of a vertical foot. */
const IN_FRONT = 27;

/** Every new game and reset puts the ball on the black middle attacker. */
export const START_LAYOUT: Layout = {
  ball: [RODS[5].x + IN_FRONT, 0],
};
