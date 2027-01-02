import { type Arena, type ArenaId, ARENAS, isOutside } from './arena.ts';
import {
  AIR_DRAG, BALL_ARM, BALL_MAX_SPEED, BALL_R, BAR_BOTTOM, CORNER_ACCEL, CORNER_X, CORNER_Y, FIELD_HALF_X, GOAL_DRAG,
  GOAL_HALF_Y, GRAVITY, LEG_LENGTH, PIVOT_FRICTION, POS_ONE, ROD_COUNT, RODS, ROLL_FRICTION, ROLLING_SLIP,
  STRIP_SPEED, STRIP_TICKS,
} from './constants.ts';
import { round, sqrt } from './math.ts';
import { S, type SimState, toMm, toUnits } from './state.ts';

// The ball on its own: where it is, its weight, and what slows it down.

/** Gaps below this count as touching, in mm. */
export const TOUCH = 0.02;
/** Farthest from a row, along the table, that a toe can still touch a ball on the pitch. */
const BALL_REACH = sqrt((LEG_LENGTH + BALL_R) * (LEG_LENGTH + BALL_R) - BALL_ARM * BALL_ARM);

// What follows is written anew in every step before it is read, so it is no hidden state.

/** Ball position, velocity and spin while a tick is being solved, in mm, mm/tick and rad/tick. */
export const ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };

/** The arena of the tick being solved. */
export let arena: Arena = ARENAS.standard;

export function useArena(id: ArenaId): void {
  arena = ARENAS[id];
}

export function loadBall(s: SimState): void {
  ball.x = toMm(s[S.ballX]);
  ball.y = toMm(s[S.ballY]);
  ball.z = toMm(s[S.ballZ]);
  ball.vx = toMm(s[S.ballVX]);
  ball.vy = toMm(s[S.ballVY]);
  ball.vz = toMm(s[S.ballVZ]);
  ball.wx = s[S.ballWX] / POS_ONE;
  ball.wy = s[S.ballWY] / POS_ONE;
  ball.wz = s[S.ballWZ] / POS_ONE;
}

export function storeBall(s: SimState): void {
  s[S.ballX] = toUnits(ball.x);
  s[S.ballY] = toUnits(ball.y);
  s[S.ballZ] = toUnits(ball.z);
  s[S.ballVX] = toUnits(ball.vx);
  s[S.ballVY] = toUnits(ball.vy);
  s[S.ballVZ] = toUnits(ball.vz);
  s[S.ballWX] = round(ball.wx * POS_ONE);
  s[S.ballWY] = round(ball.wy * POS_ONE);
  s[S.ballWZ] = round(ball.wz * POS_ONE);
}

/** Height of the surface under the ball: the pitch, or the ground around the arena. */
export function groundHeight(): number {
  return ball.z > arena.bottom && !isOutside(arena, ball.x, ball.y) ? 0 : arena.ground;
}

export const ballSpeed = () => sqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz);

export function limitSpeed(): void {
  const speed = ballSpeed();
  if (speed <= BALL_MAX_SPEED) return;
  const keep = BALL_MAX_SPEED / speed;
  ball.vx *= keep;
  ball.vy *= keep;
  ball.vz *= keep;
  ball.wx *= keep;
  ball.wy *= keep;
  ball.wz *= keep;
}

/** Weight, and the slope of the raised corners for a ball that lies on them. */
export function applyGravity(): void {
  ball.vz -= GRAVITY;
  const onPitch = ball.z - groundHeight() - BALL_R < TOUCH;
  if (!onPitch || Math.abs(ball.x) > FIELD_HALF_X) return;
  if (Math.abs(ball.x) > CORNER_X && Math.abs(ball.y) > CORNER_Y) {
    ball.vx -= ball.x > 0 ? CORNER_ACCEL : -CORNER_ACCEL;
    ball.vy -= ball.y > 0 ? CORNER_ACCEL : -CORNER_ACCEL;
  }
}

/**
 * True once the ball is in the goal: its centre over the line and under the bar.
 * The same test slows the ball and counts the goal. No keeper can fetch a ball
 * back from there, so one that stopped without scoring would be stuck.
 */
export const inGoal = () =>
  Math.abs(ball.x) > FIELD_HALF_X && Math.abs(ball.y) < GOAL_HALF_Y && ball.z > 0 && ball.z < BAR_BOTTOM;

/** Air drag, and rolling resistance for a ball that rolls on something, which then supports it. */
export function slowBall(supported: boolean): void {
  const speed = ballSpeed();
  if (speed > 0) {
    let loss = AIR_DRAG * speed * speed;
    if (inGoal()) loss += GOAL_DRAG * speed;
    const sx = ball.vx - BALL_R * ball.wy;
    const sy = ball.vy + BALL_R * ball.wx;
    const rolling = supported && sx * sx + sy * sy < ROLLING_SLIP * ROLLING_SLIP;
    if (rolling && !rollsOut(speed)) loss += ROLL_FRICTION;
    const keep = Math.max(0, speed - loss) / speed;
    ball.vx *= keep;
    ball.vy *= keep;
    ball.vz *= keep;
    if (rolling) {
      ball.wx *= keep;
      ball.wy *= keep;
    }
  }
  if (!supported) return;
  const pivot = Math.max(0, Math.abs(ball.wz) - PIVOT_FRICTION);
  ball.wz = ball.wz < 0 ? -pivot : pivot;
}

/** Whether the ball lies on a rail or between two rows, where no figure can play it. */
export const outOfReach = () =>
  ball.z > 2 * BALL_R || RODS.every(({ x }) => Math.abs(ball.x - x) > BALL_REACH);

/**
 * Whether a slow ball is about to leave the strip between two rows, where no figure reaches it. It then keeps its
 * speed, as it would otherwise stop there and be out of play. Nothing pushes it or turns it.
 */
function rollsOut(speed: number): boolean {
  if (speed > STRIP_SPEED || inGoal() || !outOfReach()) return false;
  for (let i = 1; i < ROD_COUNT; i++) {
    const start = RODS[i - 1].x + BALL_REACH;
    const end = RODS[i].x - BALL_REACH;
    if (ball.x >= start && ball.x <= end) return Math.abs(ball.vx) * STRIP_TICKS > (ball.vx > 0 ? end - ball.x : ball.x - start);
  }
  return false;
}
