import { RODS, S, type SimState, TEAM_RODS } from '../core/index.ts';

/** Black attack rod: one row for the mouse-to-ball measurement. */
export const LAB_ROD = TEAM_RODS[0][3];
export const LAB_SLOT = 3;

/** Ball centre this far in front of the rod sits just clear of a vertical foot. */
const IN_FRONT = 27;

export function labLayout() {
  return {
    ball: [RODS[LAB_ROD].x + IN_FRONT, 0] as [number, number],
    rods: { [LAB_ROD]: 0 },
  };
}

/** Puts the ball back on its spot at rest and returns the velocity the hit gave it. */
export function pinBall(state: SimState): { vx: number; vy: number } {
  const vx = state[S.ballVX];
  const vy = state[S.ballVY];
  state[S.ballX] = state[S.spotX];
  state[S.ballY] = state[S.spotY];
  state[S.ballVX] = 0;
  state[S.ballVY] = 0;
  return { vx, vy };
}
