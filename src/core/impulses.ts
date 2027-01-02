import { ball } from './ball.ts';
import { BALL_INERTIA, BALL_R, BAR_BOTTOM, BAR_THICKNESS, BOUNCE_LOSS, FIELD_HALF_X, FOOT_BOUNCE, FOOT_BOUNCE_FRONT, GOAL_HALF_Y, ROD_COUNT } from './constants.ts';
import { contact, place } from './gaps.ts';
import { sqrt } from './math.ts';
import { heldRod, moveA, moveY, ROD_INERTIA, ROD_MASS, setMotion } from './rods.ts';

// What the ball touches at one moment, and the impulses between them: bounce and friction.

/** Passes over all touching contacts. A ball in a narrow wedge needs the most. */
const SOLVER_PASSES = 60;
const SOLVED = 1e-7;

// What follows is written anew in every step before it is read, so it is no hidden state.

/** One place where the ball touches something, while its impulse is being found. */
export interface Touch {
  /** The rod of the figure touched, or -1 for a wall or the pitch. */
  rod: number;
  gap: number;
  nx: number;
  ny: number;
  nz: number;
  /** Velocity of the figure's surface per radian of rod turn. */
  spinX: number;
  spinZ: number;
  friction: number;
  /** Closing speed before the impact and the separating speed wanted after it. */
  closing: number;
  bounce: number;
  /** Impulse of a hand pressing a trapped ball, which the normal impulse never falls below. */
  press: number;
  /** Where the ball sits on the figure, along and across the table, from its middle. */
  placeX: number;
  placeY: number;
  /** Impulse that squeezes a pinched ball out along the wall. */
  outX: number;
  outY: number;
  normal: number;
  fx: number;
  fy: number;
  fz: number;
}

export const touches: Touch[] = [];
export let touching = 0;

export function forgetTouches(): void {
  touching = 0;
}

/** Bounce of a foot hit in this direction: ny is 1 or -1 from the side and 0 from the front. */
export const footBounce = (ny: number) => FOOT_BOUNCE_FRONT + (FOOT_BOUNCE - FOOT_BOUNCE_FRONT) * ny * ny;

export function addTouch(rod: number, friction: number, bounce: number): void {
  if (touching === touches.length) touches.push({} as Touch);
  const c = touches[touching++];
  const { gap, nx, ny, nz, spinX, spinZ } = contact;
  c.rod = rod;
  c.gap = gap;
  c.nx = nx;
  c.ny = ny;
  c.nz = nz;
  c.spinX = spinX;
  c.spinZ = spinZ;
  c.friction = friction;
  c.press = c.outX = c.outY = 0;
  c.placeX = rod < 0 ? 0 : place.x;
  c.placeY = rod < 0 ? 0 : place.y;
  c.closing = Math.max(0, -normalSpeed(c));
  c.bounce = rod >= 0 && heldRod[rod] !== 0 ? bounceOffHeld(c, bounce) : bounceSpeed(c.closing, bounce);
}

const bounceSpeed = (hit: number, share: number) => share * Math.max(0, hit - BOUNCE_LOSS);

/**
 * The hand drives a held foot, so the foot's own motion is passed on one to one and only the
 * speed the ball brings along bounces. But no hand is stiff enough to stop the row from giving
 * way under the ball for a moment, which takes as much of the bounce as on a row nobody holds.
 */
function bounceOffHeld(c: Touch, share: number): number {
  const brought = Math.max(0, -(ball.vx * c.nx + ball.vy * c.ny + ball.vz * c.nz));
  return bounceSpeed(Math.min(c.closing, brought), Math.max(0, (1 + share) / giveOfRow(c) - 1));
}

/**
 * How much more the ball and the row give way to each other than the ball alone. A row is light
 * to turn, so it gives way to a pass from another row, but heavy to slide.
 */
function giveOfRow(c: Touch): number {
  const lever = c.spinX * c.nx + c.spinZ * c.nz;
  return 1 + (c.ny * c.ny) / ROD_MASS[c.rod] + (lever * lever) / ROD_INERTIA[c.rod];
}

export function normalSpeed(c: Touch): number {
  let v = ball.vx * c.nx + ball.vy * c.ny + ball.vz * c.nz;
  if (c.rod >= 0) {
    v -= moveA[c.rod] * (c.spinX * c.nx + c.spinZ * c.nz) + moveY[c.rod] * c.ny;
  }
  return v;
}

/** Applies an impulse to the ball at the contact, and its opposite to a free rod. */
function push(c: Touch, jx: number, jy: number, jz: number, t: number): void {
  ball.vx += jx;
  ball.vy += jy;
  ball.vz += jz;
  const k = BALL_R / BALL_INERTIA;
  ball.wx -= k * (c.ny * jz - c.nz * jy);
  ball.wy -= k * (c.nz * jx - c.nx * jz);
  ball.wz -= k * (c.nx * jy - c.ny * jx);
  if (c.rod < 0 || heldRod[c.rod] !== 0) return;
  setMotion(
    c.rod,
    moveY[c.rod] - jy / ROD_MASS[c.rod],
    moveA[c.rod] - (jx * c.spinX + jz * c.spinZ) / ROD_INERTIA[c.rod],
    t,
  );
}

/** Newton's law along the normal: enough impulse to separate at the wanted speed. */
function solveNormal(c: Touch, t: number): number {
  const give = c.rod >= 0 && heldRod[c.rod] === 0 ? giveOfRow(c) : 1;
  const total = Math.max(c.press, c.normal + (c.bounce - normalSpeed(c)) / give);
  const j = total - c.normal;
  c.normal = total;
  push(c, j * c.nx, j * c.ny, j * c.nz, t);
  return Math.abs(j);
}

/** Coulomb friction: stops the slip if it can, limited by the normal impulse. */
function solveFriction(c: Touch, t: number): number {
  let sx = ball.vx - BALL_R * (ball.wy * c.nz - ball.wz * c.ny);
  let sy = ball.vy - BALL_R * (ball.wz * c.nx - ball.wx * c.nz);
  let sz = ball.vz - BALL_R * (ball.wx * c.ny - ball.wy * c.nx);
  let give = 1 + (BALL_R * BALL_R) / BALL_INERTIA;
  if (c.rod >= 0) {
    sx -= c.spinX * moveA[c.rod];
    sy -= moveY[c.rod];
    sz -= c.spinZ * moveA[c.rod];
    if (heldRod[c.rod] === 0) {
      const arm2 = c.spinX * c.spinX + c.spinZ * c.spinZ;
      give += 1 / ROD_MASS[c.rod] + arm2 / ROD_INERTIA[c.rod];
    }
  }
  const along = sx * c.nx + sy * c.ny + sz * c.nz;
  let fx = c.fx - (sx - along * c.nx) / give;
  let fy = c.fy - (sy - along * c.ny) / give;
  let fz = c.fz - (sz - along * c.nz) / give;
  const size = sqrt(fx * fx + fy * fy + fz * fz);
  const limit = c.friction * Math.max(0, c.normal);
  if (size > limit) {
    const keep = limit / size;
    fx *= keep;
    fy *= keep;
    fz *= keep;
  }
  const jx = fx - c.fx;
  const jy = fy - c.fy;
  const jz = fz - c.fz;
  c.fx = fx;
  c.fy = fy;
  c.fz = fz;
  push(c, jx, jy, jz, t);
  return Math.abs(jx) + Math.abs(jy) + Math.abs(jz);
}

/** The motion of the ball and the rows before an impact. */
export const before = { vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };
const beforeY = new Float64Array(ROD_COUNT);
const beforeA = new Float64Array(ROD_COUNT);

/** Keeps the motion of the ball, to find the impulses anew from there. */
export function rememberBall(): void {
  before.vx = ball.vx;
  before.vy = ball.vy;
  before.vz = ball.vz;
  before.wx = ball.wx;
  before.wy = ball.wy;
  before.wz = ball.wz;
}

export function rememberRods(): void {
  beforeY.set(moveY);
  beforeA.set(moveA);
}

/** Undoes all impulses, but not what was done to the rods that are held. */
export function undoImpulses(t: number): void {
  ball.vx = before.vx;
  ball.vy = before.vy;
  ball.vz = before.vz;
  ball.wx = before.wx;
  ball.wy = before.wy;
  ball.wz = before.wz;
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    if (heldRod[rod] === 0) setMotion(rod, beforeY[rod], beforeA[rod], t);
  }
}

export function findImpulses(t: number): void {
  for (let i = 0; i < touching; i++) {
    const c = touches[i];
    c.normal = c.fx = c.fy = c.fz = 0;
    ball.vx += c.outX;
    ball.vy += c.outY;
  }
  for (let pass = 0; pass < SOLVER_PASSES; pass++) {
    let change = 0;
    for (let i = 0; i < touching; i++) {
      change += solveNormal(touches[i], t);
      change += solveFriction(touches[i], t);
    }
    if (change < SOLVED) break;
  }
}

/**
 * How hard the ball hit each thing in the last step: the change of its speed, in mm/tick. What only holds or presses
 * the ball is no hit. It is there for the sounds, and the match does not depend on it either.
 */
export const lastHits = { row: 0, wall: 0, post: 0, ground: 0 };

/**
 * How far from the edge of a goal the ball still sounds like it hit the post, in mm, in each direction. It is much more than
 * the posts that are seen, which the ball hardly ever meets.
 */
const POST = 40;

/** Whether the ball touches a post or the crossbar there, and not the wall further away or the pitch below. */
function onPost({ gap, nx, ny, nz }: Touch): boolean {
  const reach = BALL_R + gap;
  const [x, y, z] = [Math.abs(ball.x - nx * reach), Math.abs(ball.y - ny * reach), ball.z - nz * reach];
  return Math.abs(x - FIELD_HALF_X) < POST && y < GOAL_HALF_Y + POST && z > 1 && z < BAR_BOTTOM + BAR_THICKNESS + POST;
}

export function noteHits(): void {
  for (let i = 0; i < touching; i++) {
    const { rod, nz, normal, press } = touches[i];
    const on = rod >= 0 ? 'row' : onPost(touches[i]) ? 'post' : nz > 0.9 ? 'ground' : 'wall';
    lastHits[on] = Math.max(lastHits[on], normal - press);
  }
}
