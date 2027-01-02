import { arena, ball, groundHeight, TOUCH } from './ball.ts';
import { barContact, type Contact, createContact, PART_COUNT, partContact, solidContact } from './collision.ts';
import { BALL_MAX_SPEED, BALL_R, FOOT_HALF_THICKNESS, LEG_LENGTH, ROD_COUNT, ROD_HEIGHT, RODS } from './constants.ts';
import { cos, sin, sqrt } from './math.ts';
import { moveA, moveY, poseA, poseY } from './rods.ts';

// How far the ball is from everything around it, and so how far it can move before it touches something.

/**
 * Smallest advance, as a share of a tick. At top speed the ball and a foot close
 * by about 2 mm in that time, far less than the ball's radius, so nothing tunnels.
 */
const MIN_ADVANCE = 1 / 64;
/** Upper bound on the distance from a rod's axis to any point of its figures. */
const REACH = LEG_LENGTH + FOOT_HALF_THICKNESS;
/** Below this horizontal share of the normal the ball is under the sole, not beside it. */
export const UNDER_SOLE = 0.45;

// What follows is written anew in every step before it is read, so it is no hidden state.

export const contact = createContact();

/** Shapes on a rod: the bar comes first, then the parts of each figure. */
export const BAR_SHAPES = 1;
export const shapeCount = (rod: number) => BAR_SHAPES + RODS[rod].count * PART_COUNT;

/** The ball's place on the figure measured last: off the middle of its front, and of its side. */
export const place = { x: 0, y: 0 };

/** Measures the ball against one shape of a rod at time t of the tick. */
export function touchShape(rod: number, shape: number, t: number): void {
  const { x, count, spacing } = RODS[rod];
  if (shape < BAR_SHAPES) {
    barContact(ball.x - x, ball.z - ROD_HEIGHT, contact);
    place.x = place.y = 0;
    return;
  }
  const part = (shape - BAR_SHAPES) % PART_COUNT;
  const i = (shape - BAR_SHAPES - part) / PART_COUNT;
  const angle = poseA[rod] + moveA[rod] * t;
  const figY = poseY[rod] + moveY[rod] * t + (i - (count - 1) / 2) * spacing;
  const sinA = sin(angle);
  const cosA = cos(angle);
  const dx = ball.x - x;
  const dz = ball.z - ROD_HEIGHT;
  place.x = (dx * cosA + dz * sinA) * (cosA < 0 ? -1 : 1);
  place.y = ball.y - figY;
  partContact(part, dx, place.y, dz, sinA, cosA, contact);
}

export function touchGround(): void {
  contact.gap = ball.z - groundHeight() - BALL_R;
  contact.nx = 0;
  contact.ny = 0;
  contact.nz = 1;
  contact.spinX = 0;
  contact.spinZ = 0;
}

export function canReach(rod: number, margin: number): boolean {
  return Math.abs(ball.x - RODS[rod].x) <= REACH + BALL_R + margin;
}

/**
 * How far the tick can advance from t before the ball could touch anything.
 * Along a straight path the gap to a convex shape shrinks no faster than its
 * first derivative, and rotation moves no point of a figure faster than its arm.
 */
export function safeAdvance(t: number): number {
  let advance = 1 - t;
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    if (!canReach(rod, BALL_MAX_SPEED)) continue;
    for (let shape = 0; shape < shapeCount(rod); shape++) {
      touchShape(rod, shape, t);
      const along =
        ball.vx * contact.nx + (ball.vy - moveY[rod]) * contact.ny + ball.vz * contact.nz;
      const closing = Math.max(0, -along) + Math.abs(moveA[rod]) * REACH;
      if (closing > 0) advance = Math.min(advance, contact.gap / closing);
    }
  }
  for (const solid of arena.solids) {
    solidContact(solid, ball.x, ball.y, ball.z, contact);
    const closing = -(ball.vx * contact.nx + ball.vy * contact.ny + ball.vz * contact.nz);
    if (closing > 0) advance = Math.min(advance, contact.gap / closing);
  }
  if (ball.vz < 0) {
    touchGround();
    advance = Math.min(advance, contact.gap / -ball.vz);
  }
  return Math.min(Math.max(advance, MIN_ADVANCE), 1 - t);
}

/** Moves the ball out of what it overlaps, without giving it speed. */
export function clearOverlap({ gap, nx, ny, nz }: Pick<Contact, 'gap' | 'nx' | 'ny' | 'nz'>): void {
  if (gap >= 0) return;
  if (nz < 0 && ball.z - groundHeight() - BALL_R < TOUCH) {
    // Pressed from above on the ground, the ball can only move aside. Under the sole it is held.
    const flat = sqrt(nx * nx + ny * ny);
    if (flat < UNDER_SOLE) return;
    ball.x -= (gap * nx) / (flat * flat);
    ball.y -= (gap * ny) / (flat * flat);
    return;
  }
  ball.x -= gap * nx;
  ball.y -= gap * ny;
  ball.z -= gap * nz;
}

/** The table wins over a figure that squeezes the ball into it. */
export function keepOutOfTable(): void {
  for (const solid of arena.solids) {
    solidContact(solid, ball.x, ball.y, ball.z, contact);
    clearOverlap(contact);
  }
  touchGround();
  clearOverlap(contact);
}
