import {
  BALL_R, ROOM_FLOOR, S, type SimState, TABLE_BOTTOM, TABLE_HALF_X, TABLE_HALF_Y, TICK_RATE, toMm, toUnits, ARENAS,
} from '../src/core/index.ts';
import { createContact, solidContact } from '../src/core/collision.ts';
import { ballX, ballY } from './helpers.ts';

export function shoot(s: SimState, vx: number, vy: number): void {
  s[S.ballVX] = toUnits(vx);
  s[S.ballVY] = toUnits(vy);
}

export const speed = (s: SimState) => Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY])) * TICK_RATE;

const solid = createContact();

/** How deep the ball is in the pitch, a wall, a goal or the score cubes. Beside the table it only meets the floor. */
export function sunk(s: SimState): number {
  const z = toMm(s[S.ballZ]);
  const beside = Math.abs(ballX(s)) > TABLE_HALF_X || Math.abs(ballY(s)) > TABLE_HALF_Y;
  let depth = (beside || z < TABLE_BOTTOM ? ROOM_FLOOR : 0) + BALL_R - z;
  for (const shape of ARENAS.standard.solids) {
    solidContact(shape, ballX(s), ballY(s), z, solid);
    depth = Math.max(depth, -solid.gap);
  }
  return depth;
}
