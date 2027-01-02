import { JAM_SPEED, LEG_LENGTH, PINCH_ROUNDING, PRESS_LOAD, SLIP_SPEED } from './constants.ts';
import { UNDER_SOLE } from './gaps.ts';
import { before, normalSpeed, type Touch, touches, touching } from './impulses.ts';
import { sqrt } from './math.ts';
import { heldRod, moveA, moveY, setMotion, slideStopped, windSlide, windTurn } from './rods.ts';
import { R, rodBase, type SimState, toMm } from './state.ts';

// A ball that a foot presses against the pitch, a wall or another foot: it holds the row back, or slips out.

/** Below this one the ball is right under the sole and leans to neither side. */
const CENTRED = 1e-3;
/** Up to this slope along the wall, the face that presses on the ball counts as flat. */
const FLAT = 1e-6;
/** A ball closer than this to the middle of a figure still slips to one side, in mm. */
const PINCH_MIN_OFF = 0.25;

/** The wall that a figure pushes the ball into, if there is one. */
function wallBehind(c: Touch): Touch | undefined {
  for (let i = 0; i < touching; i++) {
    const wall = touches[i];
    if (wall.rod < 0 && wall.nx * c.nx + wall.ny * c.ny < -UNDER_SOLE) return wall;
  }
  return undefined;
}

/** Whether the ball is caught between this foot and the ground under it. */
function onGroundUnder(c: Touch): boolean {
  if (c.nz >= 0) return false;
  for (let i = 0; i < touching; i++) if (touches[i].rod < 0 && touches[i].nz > 0.9) return true;
  return false;
}

/** Nothing holds the ball any more: it slides freely past all it touches, and does not bounce. */
function breakGrip(): void {
  for (let i = 0; i < touching; i++) touches[i].friction = touches[i].bounce = 0;
}

/**
 * A ball pinched against a wall squirts out. Between two flat faces friction would hold it
 * for ever, but a real hand trembles, which breaks that grip, and real faces are slightly
 * round, so the ball slips away from the middle of the figure, faster the further it gets.
 */
function squeezeOut(c: Touch, wall: Touch): void {
  breakGrip();
  const alongX = Math.abs(wall.ny) > Math.abs(wall.nx);
  const off = alongX ? c.placeX : c.placeY;
  // On a corner of the figure the ball goes the way the corner already points.
  const slope = alongX ? c.nx : c.ny;
  const way = Math.abs(slope) > FLAT ? slope : off;
  const size = c.press * Math.min(1, Math.max(Math.abs(off), PINCH_MIN_OFF) / PINCH_ROUNDING);
  const out = way < 0 ? -size : size;
  c.outX = alongX ? out : 0;
  c.outY = alongX ? 0 : out;
}

/**
 * A hard flick onto a ball under the foot breaks the grip that holds it there. The ball
 * shoots out on the side it already leans to, at half the speed of the hand, like a ball
 * that rolls under a sole, and the foot follows through once the ball is out of its way.
 */
function slipOut(c: Touch, handSpeed: number, turn: number): void {
  breakGrip();
  const sideways = sqrt(c.nx * c.nx + c.ny * c.ny);
  // Right under the sole it leans to no side, so it goes along with the foot.
  const centred = sideways < CENTRED;
  const dx = centred ? (c.spinX * turn < 0 ? -1 : 1) : c.nx / sideways;
  const dy = centred ? 0 : c.ny / sideways;
  const missing = Math.max(0, handSpeed / 2 - (before.vx * dx + before.vy * dy));
  c.outX = missing * dx;
  c.outY = missing * dy;
}

/**
 * Stops held rods whose foot still drives into the ball after solving: the ball is
 * caught against the pitch, a wall or another foot, and holds the rod back the way
 * it holds a real one. Returns whether a rod was stopped.
 */
export function stopJammedRods(s: SimState, t: number): boolean {
  let stopped = false;
  for (let i = 0; i < touching; i++) {
    const c = touches[i];
    if (c.rod >= 0 && heldRod[c.rod] !== 0 && stopIfJammed(s, c, t)) stopped = true;
  }
  return stopped;
}

function stopIfJammed(s: SimState, c: Touch, t: number): boolean {
  const { rod } = c;
  const rest = -normalSpeed(c);
  if (rest < JAM_SPEED || rest < 0.02 * c.closing) return false;

  // Of the turn and the slide, only what drives the foot into the ball stops.
  const lever = c.spinX * c.nx + c.spinZ * c.nz;
  const spin = moveA[rod];
  const turn = lever * spin;
  const slide = moveY[rod] * c.ny;
  const share = 0.25 * (Math.max(0, turn) + Math.max(0, slide));
  const stopTurn = turn > 0 && turn >= share;
  const stopSlide = slide > 0 && slide >= share;
  if (!stopTurn && !stopSlide) return false;

  // A sole sliding over the top of the ball is lifted by it. The hand gives way in
  // the turn long before the ball could stop the whole row from sliding.
  const onTop = c.nz < 0 && c.nx * c.nx + c.ny * c.ny < UNDER_SOLE * UNDER_SOLE;
  const lifted = onTop && slide > 0 && Math.abs(lever) > LEG_LENGTH / 4;
  if (lifted) setMotion(rod, moveY[rod], -slide / lever, t);
  else setMotion(rod, stopSlide ? 0 : moveY[rod], stopTurn ? 0 : spin, t);
  if (stopSlide && !lifted) slideStopped[rod] = 1;

  const wall = wallBehind(c);
  const handSpeed = toMm(s[rodBase(rod) + R.spinReach]);
  if (!wall && stopTurn && !lifted && handSpeed >= SLIP_SPEED && onGroundUnder(c)) {
    // The hand is not held back, so the rest of the flick follows.
    slipOut(c, handSpeed, spin);
    return true;
  }

  // What the hand asks for and the ball prevents is the hand pressing on the ball.
  const slidePress = wall && stopSlide && !lifted ? windSlide(s, rod) : 0;
  const turnPress = stopTurn || lifted ? windTurn(s, rod) : 0;
  c.press = PRESS_LOAD * Math.max(slidePress, turnPress);
  if (wall) squeezeOut(c, wall);
  return true;
}
