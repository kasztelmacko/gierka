import {
  BALL_R,
  createInput,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  I,
  RODS,
  S,
  type SimState,
  type StepScope,
  step,
  TEAM_RODS,
  TICK_RATE,
  toMm,
  toUnits,
} from '../core/index.ts';

/** Black attack rod: one row for the mouse-to-ball measurement. */
export const LAB_ROD = TEAM_RODS[0][3];
export const LAB_SLOT = 3;
/** The middle figure, the only one the lab draws. */
export const LAB_FIGURE = 1;
export const LAB_SCOPE: StepScope = { rod: LAB_ROD, figure: LAB_FIGURE };

/** Green goalkeeper, the enemy row in the two-row setup. */
export const ENEMY_ROD = TEAM_RODS[1][0];
export const PLAY_SCOPE: StepScope = {
  only: [
    { rod: LAB_ROD, figure: LAB_FIGURE },
    { rod: ENEMY_ROD, figure: 0 },
  ],
};

/** Ball centre this far in front of the rod sits just clear of a vertical foot. */
const IN_FRONT = 27;

export function labLayout() {
  return {
    ball: [RODS[LAB_ROD].x + IN_FRONT, 0] as [number, number],
    rods: { [LAB_ROD]: 0 },
  };
}

/** Ball in front of the black attack figure, with the green keeper on its line. */
export function playLayout() {
  return {
    ball: [RODS[LAB_ROD].x + IN_FRONT, 0] as [number, number],
    rods: { [LAB_ROD]: 0, [ENEMY_ROD]: 0 },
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
  state[S.ballWX] = 0;
  state[S.ballWY] = 0;
  state[S.ballWZ] = 0;
}

/** Puts the ball back on its spot at rest and returns the velocity the hit gave it. */
export function pinBall(state: SimState): { vx: number; vy: number } {
  const vx = state[S.ballVX];
  const vy = state[S.ballVY];
  state[S.ballX] = state[S.spotX];
  state[S.ballY] = state[S.spotY];
  state[S.ballVX] = 0;
  state[S.ballVY] = 0;
  state[S.ballWX] = 0;
  state[S.ballWY] = 0;
  state[S.ballWZ] = 0;
  return { vx, vy };
}

/** Ball positions, in mm, if this velocity were left to run, including bounces off walls and figures. */
export function predictPath(state: SimState, vx: number, vy: number, enemyHeld = true): [number, number][] {
  const sim = state.slice();
  sim[S.ballVX] = vx;
  sim[S.ballVY] = vy;
  const input = createInput();
  input[LAB_ROD * I.size + I.hold] = 1;
  input[ENEMY_ROD * I.size + I.hold] = enemyHeld ? 1 : 0;
  const points: [number, number][] = [[toMm(sim[S.ballX]), toMm(sim[S.ballY])]];
  for (let i = 0; i < TICK_RATE * 4; i++) {
    // Hold the player figure at the pose it has now. The enemy row follows
    // the held or unheld choice, so a free keeper can move when the ball hits it.
    step(sim, input, PLAY_SCOPE);
    points.push([toMm(sim[S.ballX]), toMm(sim[S.ballY])]);
    if (sim[S.goalTimer] > 0) break;
    const speed = Math.hypot(toMm(sim[S.ballVX]), toMm(sim[S.ballVY]));
    if (speed < 0.04) break;
  }
  return points;
}
