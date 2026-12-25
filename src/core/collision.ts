import {
  BALL_R,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  FOOT_EDGE,
  FOOT_HALF_THICKNESS,
  FOOT_HALF_WIDTH,
  GOAL_DEPTH,
  GOAL_HALF_Y,
  LEG_LENGTH,
  ROD_HEIGHT,
} from './constants.ts';
import { sqrt } from './math.ts';

/** Distance from the ball to a shape. The normal points from the shape to the ball. */
export interface Contact {
  /** Gap in mm, negative when overlapping. */
  gap: number;
  nx: number;
  ny: number;
  /** Vertical part of the normal. The ball itself only moves in the plane. */
  nz: number;
  /** Velocity of the touching point per radian of rod rotation. */
  spinX: number;
  spinZ: number;
}

export const createContact = (): Contact => ({ gap: 0, nx: 0, ny: 0, nz: 0, spinX: 0, spinZ: 0 });

/** Ball centre height relative to the rod axis. */
const BALL_Z = BALL_R - ROD_HEIGHT;
/** Rounded sole, so a leaning foot can ride over the ball. */
const SOLE_R = FOOT_HALF_THICKNESS;
const SOLE_ALONG = LEG_LENGTH - SOLE_R;
const sole = createContact();

function writeContact(
  out: Contact,
  gap: number,
  na: number,
  nc: number,
  ny: number,
  qa: number,
  qc: number,
  sinA: number,
  cosA: number,
): void {
  out.gap = gap;
  out.nx = na * sinA + nc * cosA;
  out.ny = ny;
  out.nz = nc * sinA - na * cosA;
  out.spinX = qa * cosA - qc * sinA;
  out.spinZ = qa * sinA + qc * cosA;
}

/**
 * Ball against one figure: a box hanging from the rod, LEG_LENGTH long, with
 * slightly rounded vertical edges. (dx, dy) is the ball centre relative to the figure.
 */
function boxContact(dx: number, dy: number, sinA: number, cosA: number, out: Contact): void {
  const along = dx * sinA - BALL_Z * cosA;
  const across = dx * cosA + BALL_Z * sinA;
  const innerC = FOOT_HALF_THICKNESS - FOOT_EDGE;
  const innerY = FOOT_HALF_WIDTH - FOOT_EDGE;
  let qa = along < 0 ? 0 : along > LEG_LENGTH ? LEG_LENGTH : along;
  let qc = across < -innerC ? -innerC : across > innerC ? innerC : across;
  let qy = dy < -innerY ? -innerY : dy > innerY ? innerY : dy;
  let na = along - qa;
  let nc = across - qc;
  let ny = dy - qy;
  const dist = sqrt(na * na + nc * nc + ny * ny);
  let gap: number;
  if (dist > 1e-9) {
    na /= dist;
    nc /= dist;
    ny /= dist;
    gap = dist - FOOT_EDGE - BALL_R;
    qa += na * FOOT_EDGE;
    qc += nc * FOOT_EDGE;
  } else {
    const exitC = innerC - (across < 0 ? -across : across);
    const exitY = innerY - (dy < 0 ? -dy : dy);
    na = 0;
    if (exitC <= exitY) {
      nc = across < 0 ? -1 : 1;
      ny = 0;
      gap = -(exitC + FOOT_EDGE) - BALL_R;
      qc = nc * FOOT_HALF_THICKNESS;
    } else {
      nc = 0;
      ny = dy < 0 ? -1 : 1;
      gap = -(exitY + FOOT_EDGE) - BALL_R;
      qy = ny * FOOT_HALF_WIDTH;
    }
  }
  writeContact(out, gap, na, nc, ny, qa, qc, sinA, cosA);
}

/** Rounded underside of the foot. Used only when that curve is what touches the ball. */
function soleContact(dx: number, dy: number, sinA: number, cosA: number, out: Contact): void {
  const along = dx * sinA - BALL_Z * cosA;
  const across = dx * cosA + BALL_Z * sinA;
  const qy = dy < -FOOT_HALF_WIDTH ? -FOOT_HALF_WIDTH : dy > FOOT_HALF_WIDTH ? FOOT_HALF_WIDTH : dy;
  let na = along - SOLE_ALONG;
  let nc = across;
  let ny = dy - qy;
  const dist = sqrt(na * na + nc * nc + ny * ny);
  let gap: number;
  if (dist > 1e-9) {
    na /= dist;
    nc /= dist;
    ny /= dist;
    gap = dist - SOLE_R - BALL_R;
  } else {
    na = 0;
    nc = across < 0 ? -1 : 1;
    ny = 0;
    gap = -SOLE_R - BALL_R;
  }
  writeContact(out, gap, na, nc, ny, SOLE_ALONG + na * SOLE_R, nc * SOLE_R, sinA, cosA);
}

/**
 * Ball against one figure. Ordinary hits meet the rounded box. The rounded sole
 * takes over only when it is the surface pressing down on the ball.
 */
export function figureContact(
  dx: number,
  dy: number,
  sinA: number,
  cosA: number,
  out: Contact,
): void {
  boxContact(dx, dy, sinA, cosA, out);
  soleContact(dx, dy, sinA, cosA, sole);
  if (sole.gap < out.gap && sole.nz <= -0.7) {
    out.gap = sole.gap;
    out.nx = sole.nx;
    out.ny = sole.ny;
    out.nz = sole.nz;
    out.spinX = sole.spinX;
    out.spinZ = sole.spinZ;
  }
}

/**
 * Walls, each a convex shape so that a straight ball path has a simple lower
 * bound on the gap: 0-1 the sides, 2-5 the end walls either side of each goal
 * (their corners are the posts), 6-7 the backs of the goals.
 */
export const WALL_COUNT = 8;
export const FIRST_GOAL_BACK = 6;

export function wallContact(wall: number, x: number, y: number, out: Contact): void {
  out.nz = 0;
  out.spinX = 0;
  out.spinZ = 0;
  const sign = (wall & 1) === 0 ? 1 : -1;
  if (wall < 2) {
    out.gap = FIELD_HALF_Y - sign * y - BALL_R;
    out.nx = 0;
    out.ny = -sign;
    return;
  }
  if (wall >= FIRST_GOAL_BACK) {
    out.gap = FIELD_HALF_X + GOAL_DEPTH - sign * x - BALL_R;
    out.nx = -sign;
    out.ny = 0;
    return;
  }
  const side = wall < 4 ? 1 : -1;
  const px = FIELD_HALF_X - sign * x;
  const py = GOAL_HALF_Y - side * y;
  if (px > 0 && py > 0) {
    const d = sqrt(px * px + py * py);
    out.gap = d - BALL_R;
    out.nx = (-sign * px) / d;
    out.ny = (-side * py) / d;
  } else if (px > py) {
    out.gap = px - BALL_R;
    out.nx = -sign;
    out.ny = 0;
  } else {
    out.gap = py - BALL_R;
    out.nx = 0;
    out.ny = -side;
  }
}
