import { RODS } from './constants.ts';
import type { Layout } from './state.ts';

/** Ball centre this far in front of the team_1 attack sits just clear of a vertical foot. */
const IN_FRONT = 27;

/** A reset puts the ball here, at the middle attacker of team_1, or at that of team_2. */
export const START_LAYOUT: Layout = {
  ball: [RODS[5].x + IN_FRONT, 0],
};
