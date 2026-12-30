import { S, type SimState, TICK_RATE, toMm } from '../core/index.ts';

const KMH = (TICK_RATE / 1000) * 3.6;

/** How fast the ball is, in km/h. */
export const speedOf = (state: SimState): number =>
  toMm(Math.hypot(state[S.ballVX], state[S.ballVY], state[S.ballVZ])) * KMH;
