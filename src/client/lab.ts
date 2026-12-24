import {
  BALL_R,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  RODS,
  S,
  type SimState,
  TEAM_RODS,
  toMm,
  toUnits,
} from '../core/index.ts';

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

/** Moves the resting ball and makes that place its new spot. Distances are mm. */
export function moveBall(state: SimState, dx: number, dy: number): void {
  const maxX = FIELD_HALF_X - BALL_R;
  const maxY = FIELD_HALF_Y - BALL_R;
  const x = Math.min(maxX, Math.max(-maxX, toMm(state[S.ballX]) + dx));
  const y = Math.min(maxY, Math.max(-maxY, toMm(state[S.ballY]) + dy));
  state[S.ballX] = state[S.spotX] = toUnits(x);
  state[S.ballY] = state[S.spotY] = toUnits(y);
  state[S.ballVX] = 0;
  state[S.ballVY] = 0;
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
