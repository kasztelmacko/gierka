import {
  AIR_DRAG,
  BALL_ARM,
  BALL_INERTIA,
  BALL_MAX_SPEED,
  BALL_R,
  BAR_BOTTOM,
  BODY_BOUNCE,
  BOUNCE_LOSS,
  CORNER_ACCEL,
  CORNER_X,
  CORNER_Y,
  FIELD_HALF_X,
  FIGURE_INERTIA,
  FIGURE_MASS,
  FOOT_BOUNCE,
  FOOT_FRICTION,
  FOOT_HALF_THICKNESS,
  FREE_DRAG,
  FREE_SLIDE_FRICTION,
  FREE_SPIN_FRICTION,
  GOAL_DRAG,
  GOAL_HALF_Y,
  GOAL_PAUSE_TICKS,
  GRAVITY,
  HAND_ACCEL,
  JAM_SPEED,
  LEG_LENGTH,
  MAX_SCORE,
  PINCH_ROUNDING,
  PITCH_BOUNCE,
  PIVOT_FRICTION,
  POS_ONE,
  PRESS_LOAD,
  PRESS_TRAVEL,
  RAD_PER_UNIT,
  ROD_COUNT,
  ROD_HEIGHT,
  ROD_MAX_ANGLE,
  ROD_MAX_SPIN,
  RODS,
  ROLL_FRICTION,
  ROLLING_SLIP,
  ROOM_FLOOR,
  ROWS_GLIDE_TICKS,
  ROWS_STAY_TICKS,
  SHAFT_INERTIA,
  SHAFT_MASS,
  SLIDE_INPUT_ONE,
  SLIDE_MAX,
  SLIP_SPEED,
  SPIN_INPUT_SHIFT,
  STILL_SPEED,
  STRANDED_TICKS,
  TABLE_BOTTOM,
  TABLE_FRICTION,
  TABLE_HALF_X,
  TABLE_HALF_Y,
  TURN,
  WALL_FRICTION,
} from './constants.ts';
import {
  barContact,
  createContact,
  LEG_PARTS,
  PART_COUNT,
  partContact,
  placeScore,
  SOLIDS,
  solidContact,
} from './collision.ts';
import { pushPerRadian } from './foot-front.ts';
import { I, type TickInput } from './input.ts';
import { clamp, cos, round, sin, sqrt } from './math.ts';
import { clearFinishedMatch, R, rodBase, S, type SimState, toMm, toUnits } from './state.ts';

/** Gaps below this count as touching, in mm. */
const TOUCH = 0.02;
/**
 * Smallest advance, as a share of a tick. At top speed the ball and a foot close
 * by about 2 mm in that time, far less than the ball's radius, so nothing tunnels.
 */
const MIN_ADVANCE = 1 / 64;
/** Upper bound on the distance from a rod's axis to any point of its figures. */
const REACH = LEG_LENGTH + FOOT_HALF_THICKNESS;
/** Farthest from a row, along the table, that a toe can still touch a ball on the pitch. */
const BALL_REACH = sqrt((LEG_LENGTH + BALL_R) * (LEG_LENGTH + BALL_R) - BALL_ARM * BALL_ARM);
/** Passes over all touching contacts. A ball in a narrow wedge needs the most. */
const SOLVER_PASSES = 60;
const SOLVED = 1e-7;
/** Below this horizontal share of the normal the ball is under the sole, not beside it. */
const UNDER_SOLE = 0.45;
/** How far a hand winds up a row against a trapped ball: a turn, and a slide in position units. */
const PRESS_UNITS = PRESS_TRAVEL / LEG_LENGTH / RAD_PER_UNIT;
const PRESS_SLIDE = PRESS_TRAVEL * POS_ONE;
/** A ball closer than this to the middle of a figure still slips to one side, in mm. */
const PINCH_MIN_OFF = 0.25;

const ROD_MASS = RODS.map(({ count }) => SHAFT_MASS + FIGURE_MASS * count);
const ROD_INERTIA = RODS.map(({ count }) => SHAFT_INERTIA + FIGURE_INERTIA * count);

// Scratch storage. Every value is written before it is read within one step, so
// none of it is hidden state.
const contact = createContact();
/** Pose of each rod at the start of the tick and its motion over the tick. */
const poseY = new Float64Array(ROD_COUNT);
const poseA = new Float64Array(ROD_COUNT);
const moveY = new Float64Array(ROD_COUNT);
const moveA = new Float64Array(ROD_COUNT);
const heldRod = new Uint8Array(ROD_COUNT);
/** Rods whose slide the ball stopped in this tick. */
const slideStopped = new Uint8Array(ROD_COUNT);
/** How far the hand has wound up the slide of a row that pinches the ball, in position units. */
const slideWound = new Int32Array(ROD_COUNT);

/** Speed left after one tick of constant plus speed-dependent friction. */
function brake(v: number, constant: number): number {
  const slower = Math.max(0, Math.abs(v) * (1 - FREE_DRAG) - constant);
  return v < 0 ? -slower : slower;
}

/** The same as HAND_ACCEL, in position units. */
const ACCEL = HAND_ACCEL * POS_ONE;
/**
 * Distance the foot moves the ball for each unit of turn, in position units. Measured like
 * this, turning is as heavy as sliding.
 */
const pushPerUnit = (angle: number) => pushPerRadian(angle * RAD_PER_UNIT) * RAD_PER_UNIT * POS_ONE;

/**
 * Fastest speed of the hand since the rod last caught up with it. The rod catches up at no
 * more than this, so that a ball never leaves faster than the hand has moved.
 */
function handReach(reach: number, behind: number, asked: number): number {
  const catchingUp = behind !== 0 && behind > 0 === asked >= 0;
  return catchingUp || asked === 0 ? Math.max(reach, Math.abs(asked)) : Math.abs(asked);
}

/** Speed of a held rod that is this far from where the hand has put it. */
function follow(distance: number, speed: number, reach: number): number {
  const along = Math.max(0, distance < 0 ? -speed : speed);
  const size = Math.min(Math.abs(distance), reach, along + ACCEL);
  return round(distance < 0 ? -size : size);
}

/**
 * A held rod goes where the mouse puts it, as fast as its weight allows. A rod nobody
 * holds keeps its momentum and is slowed only by its bearings.
 */
function moveRods(s: SimState, input: TickInput): void {
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const b = rodBase(rod);
    const c = rod * I.size;
    const slide = clamp(input[c + I.slide], -SLIDE_INPUT_ONE, SLIDE_INPUT_ONE);
    const held = input[c + I.hold] !== 0 || slide !== 0;
    heldRod[rod] = held ? 1 : 0;

    const angle = s[b + R.angle];
    let target = s[b + R.target];
    let spin: number;
    if (held) {
      const asked = input[c + I.spin] * SPIN_INPUT_SHIFT;
      const hand = round(asked * pushPerUnit(target + asked / 2));
      const reach = handReach(s[b + R.spinReach], target - angle, hand);
      s[b + R.spinReach] = Math.min(reach, SLIDE_MAX * POS_ONE);
      target += asked;
      const per = pushPerUnit(angle);
      const gap = target - angle;
      const turn = follow(gap * per, s[b + R.spin] * per, s[b + R.spinReach]) / per;
      // Lands exactly where the hand is, without a rounding remainder.
      spin = clamp(Math.abs(gap - turn) * per < 1 ? gap : round(turn), -ROD_MAX_SPIN, ROD_MAX_SPIN);
    } else {
      spin = round(brake(s[b + R.spin], FREE_SPIN_FRICTION / RAD_PER_UNIT));
      target = angle + spin;
    }
    const next = angle + spin;
    let start = angle;
    if (next > ROD_MAX_ANGLE || next < -ROD_MAX_ANGLE) {
      const shift = next > 0 ? -TURN : TURN;
      start += shift;
      target += shift;
    }
    s[b + R.target] = target;
    poseA[rod] = start * RAD_PER_UNIT;
    moveA[rod] = spin * RAD_PER_UNIT;

    const y = toMm(s[b + R.y]);
    const { travel } = RODS[rod];
    slideStopped[rod] = 0;
    slideWound[rod] = 0;
    let vy: number;
    if (held) {
      const from = s[b + R.y];
      const asked = toUnits((slide / SLIDE_INPUT_ONE) * SLIDE_MAX);
      const reach = handReach(s[b + R.slideReach], s[b + R.slideTarget] - from, asked);
      s[b + R.slideReach] = reach;
      const end = toUnits(travel);
      s[b + R.slideTarget] = clamp(s[b + R.slideTarget] + asked, -end, end);
      vy = toMm(follow(s[b + R.slideTarget] - from, s[b + R.vy], reach));
    } else {
      vy = brake(toMm(s[b + R.vy]), FREE_SLIDE_FRICTION);
    }
    poseY[rod] = y;
    moveY[rod] = clamp(y + vy, -travel, travel) - y;
    s[b + R.held] = held ? 1 : 0;
  }
}

/** Share of the way back to the middle that is left after this share of the time. Starts and ends gently. */
const wayLeft = (time: number) => 1 - time * time * (3 - 2 * time);

/**
 * After a goal the rows glide back to the middle, upright, whatever the hands do. This is one tick
 * of it, which starts after this share of the time.
 */
function returnRods(s: SimState, time: number): void {
  const next = time + 1 / ROWS_GLIDE_TICKS;
  const keep = next < 1 ? wayLeft(next) / wayLeft(time) : 0;
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const b = rodBase(rod);
    const angle = s[b + R.angle];
    // The nearest way up, so that a row never unwinds whole turns.
    const upright = round(angle / TURN) * TURN;
    const target = upright + round((angle - upright) * keep);
    const y = round(s[b + R.y] * keep);
    heldRod[rod] = 1;
    slideStopped[rod] = 0;
    slideWound[rod] = 0;
    poseY[rod] = toMm(s[b + R.y]);
    moveY[rod] = toMm(y) - poseY[rod];
    poseA[rod] = angle * RAD_PER_UNIT;
    moveA[rod] = (target - angle) * RAD_PER_UNIT;
    s[b + R.target] = target;
    s[b + R.slideTarget] = y;
    s[b + R.spinReach] = s[b + R.slideReach] = 0;
  }
}

/** Writes the pose and velocity the tick left on each rod. */
function storeRods(s: SimState): void {
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const b = rodBase(rod);
    const { travel } = RODS[rod];
    const y = clamp(poseY[rod] + moveY[rod], -travel, travel);
    s[b + R.y] = toUnits(y);
    // Sliding that the ball prevents is lost, but for the pressure on a pinched ball. A free
    // rod is picked up where it is.
    if (slideStopped[rod] !== 0 || heldRod[rod] === 0) s[b + R.slideTarget] = s[b + R.y] + slideWound[rod];
    s[b + R.vy] = y === travel || y === -travel ? 0 : toUnits(moveY[rod]);
    let angle = round((poseA[rod] + moveA[rod]) / RAD_PER_UNIT);
    if (angle > ROD_MAX_ANGLE || angle < -ROD_MAX_ANGLE) {
      const shift = angle > 0 ? -TURN : TURN;
      angle += shift;
      s[b + R.target] += shift;
    }
    s[b + R.angle] = angle;
    s[b + R.spin] = round(moveA[rod] / RAD_PER_UNIT);
  }
}

/** Gives a rod a new velocity from time t on, keeping the pose it has at t. */
function setMotion(rod: number, vy: number, spin: number, t: number): void {
  const y = poseY[rod] + moveY[rod] * t;
  const a = poseA[rod] + moveA[rod] * t;
  const left = 1 - t;
  const { travel } = RODS[rod];
  const end = clamp(y + vy * left, -travel, travel);
  moveY[rod] = left > 1e-6 ? (end - y) / left : vy;
  moveA[rod] = spin;
  poseY[rod] = y - moveY[rod] * t;
  poseA[rod] = a - spin * t;
}

/** Ball position, velocity and spin while a tick is being solved, in mm, mm/tick and rad/tick. */
const ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };

/** Shapes on a rod: the bar comes first, then the parts of each figure. */
const BAR_SHAPES = 1;
const shapeCount = (rod: number) => BAR_SHAPES + RODS[rod].count * PART_COUNT;

/** The ball's place on the figure measured last: off the middle of its front, and of its side. */
const place = { x: 0, y: 0 };

/** Measures the ball against one shape of a rod at time t of the tick. */
function touchShape(rod: number, shape: number, t: number): void {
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

/** Height of the surface under the ball: the pitch, or the floor of the room beside the table. */
function groundHeight(): number {
  const over = Math.abs(ball.x) <= TABLE_HALF_X && Math.abs(ball.y) <= TABLE_HALF_Y;
  return over && ball.z > TABLE_BOTTOM ? 0 : ROOM_FLOOR;
}

function touchGround(): void {
  contact.gap = ball.z - groundHeight() - BALL_R;
  contact.nx = 0;
  contact.ny = 0;
  contact.nz = 1;
  contact.spinX = 0;
  contact.spinZ = 0;
}

function canReach(rod: number, margin: number): boolean {
  return Math.abs(ball.x - RODS[rod].x) <= REACH + BALL_R + margin;
}

/** One place where the ball touches something, while its impulse is being found. */
interface Touch {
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

const touches: Touch[] = [];
let touching = 0;
/** Whether the ball rested on or hit something below it in this tick. */
let supported = false;

function addTouch(rod: number, friction: number, bounce: number): void {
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
  let hit = c.closing;
  if (rod >= 0 && heldRod[rod] !== 0) {
    // The hand drives a held foot, so the foot's own motion is passed on one to
    // one and only the speed the ball brings along bounces.
    hit = Math.min(hit, Math.max(0, -(ball.vx * nx + ball.vy * ny + ball.vz * nz)));
  }
  c.bounce = bounce * Math.max(0, hit - BOUNCE_LOSS);
}

function normalSpeed(c: Touch): number {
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
  let give = 1;
  if (c.rod >= 0 && heldRod[c.rod] === 0) {
    const lever = c.spinX * c.nx + c.spinZ * c.nz;
    give += (c.ny * c.ny) / ROD_MASS[c.rod] + (lever * lever) / ROD_INERTIA[c.rod];
  }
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

const before = { vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };
const beforeY = new Float64Array(ROD_COUNT);
const beforeA = new Float64Array(ROD_COUNT);

function findImpulses(t: number): void {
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

/** The wall that a figure pushes the ball into, if there is one. */
function wallBehind(c: Touch): Touch | undefined {
  for (let i = 0; i < touching; i++) {
    const wall = touches[i];
    if (wall.rod < 0 && wall.nx * c.nx + wall.ny * c.ny < -UNDER_SOLE) return wall;
  }
  return undefined;
}

/**
 * A ball pinched against a wall squirts out. Between two flat faces friction would hold it
 * for ever, but a real hand trembles, which breaks that grip, and real faces are slightly
 * round, so the ball slips away from the middle of the figure, faster the further it gets.
 * Squeezed from both sides it does not bounce.
 */
function squeezeOut(c: Touch, wall: Touch): void {
  for (let i = 0; i < touching; i++) touches[i].friction = touches[i].bounce = 0;
  const alongX = Math.abs(wall.ny) > Math.abs(wall.nx);
  const off = alongX ? c.placeX : c.placeY;
  // On a corner of the figure the ball goes the way the corner already points.
  const slope = alongX ? c.nx : c.ny;
  const way = Math.abs(slope) > 1e-6 ? slope : off;
  const size = c.press * Math.min(1, Math.max(Math.abs(off), PINCH_MIN_OFF) / PINCH_ROUNDING);
  const out = way < 0 ? -size : size;
  c.outX = alongX ? out : 0;
  c.outY = alongX ? 0 : out;
}

/** Whether the ball is caught between this foot and the ground under it. */
function onGroundUnder(c: Touch): boolean {
  if (c.nz >= 0) return false;
  for (let i = 0; i < touching; i++) if (touches[i].rod < 0 && touches[i].nz > 0.9) return true;
  return false;
}

/**
 * A hard flick onto a ball under the foot breaks the grip that holds it there. The ball
 * shoots out on the side it already leans to, at half the speed of the hand, like a ball
 * that rolls under a sole, and the foot follows through once the ball is out of its way.
 */
function slipOut(c: Touch, reach: number, turn: number): void {
  for (let i = 0; i < touching; i++) touches[i].friction = touches[i].bounce = 0;
  const flat = sqrt(c.nx * c.nx + c.ny * c.ny);
  const level = flat < 1e-3;
  const dx = level ? (c.spinX * turn < 0 ? -1 : 1) : c.nx / flat;
  const dy = level ? 0 : c.ny / flat;
  const missing = Math.max(0, reach / 2 - (before.vx * dx + before.vy * dy));
  c.outX = missing * dx;
  c.outY = missing * dy;
}

/**
 * Stops a held rod whose foot still drives into the ball after solving: the ball is
 * caught against the pitch, a wall or another foot, and holds the rod back the way
 * it holds a real one. Returns whether a rod was stopped.
 */
function stopJammedRods(s: SimState, t: number): boolean {
  let stopped = false;
  for (let i = 0; i < touching; i++) {
    const c = touches[i];
    if (c.rod < 0 || heldRod[c.rod] === 0) continue;
    const rest = -normalSpeed(c);
    if (rest < JAM_SPEED || rest < 0.02 * c.closing) continue;
    const lever = c.spinX * c.nx + c.spinZ * c.nz;
    const spin = moveA[c.rod];
    const turn = lever * spin;
    const slide = moveY[c.rod] * c.ny;
    const share = 0.25 * (Math.max(0, turn) + Math.max(0, slide));
    const stopTurn = turn > 0 && turn >= share;
    const stopSlide = slide > 0 && slide >= share;
    if (!stopTurn && !stopSlide) continue;
    // A sole sliding over the top of the ball is lifted by it. The hand gives way in
    // the turn long before the ball could stop the whole row from sliding.
    const onTop = c.nz < 0 && c.nx * c.nx + c.ny * c.ny < UNDER_SOLE * UNDER_SOLE;
    const lifted = onTop && slide > 0 && Math.abs(lever) > LEG_LENGTH / 4;
    if (lifted) setMotion(c.rod, moveY[c.rod], -slide / lever, t);
    else setMotion(c.rod, stopSlide ? 0 : moveY[c.rod], stopTurn ? 0 : moveA[c.rod], t);
    const wall = wallBehind(c);
    const reach = toMm(s[rodBase(c.rod) + R.spinReach]);
    if (!wall && stopTurn && !lifted && reach >= SLIP_SPEED && onGroundUnder(c)) {
      // The hand is not held back, so the rest of the flick follows.
      if (stopSlide) slideStopped[c.rod] = 1;
      slipOut(c, reach, spin);
      stopped = true;
      continue;
    }
    let wind = 0;
    if (stopSlide && !lifted) {
      slideStopped[c.rod] = 1;
      if (wall) {
        const b = rodBase(c.rod);
        const y = toUnits(poseY[c.rod] + moveY[c.rod]);
        slideWound[c.rod] = clamp(s[b + R.slideTarget] - y, -PRESS_SLIDE, PRESS_SLIDE);
        wind = Math.abs(slideWound[c.rod]) / PRESS_SLIDE;
      }
    }
    if (stopTurn || lifted) {
      // The turn the mouse asks for and the ball prevents is the hand pressing on it.
      const b = rodBase(c.rod);
      const angle = round((poseA[c.rod] + moveA[c.rod]) / RAD_PER_UNIT);
      const wound = clamp(s[b + R.target] - angle, -PRESS_UNITS, PRESS_UNITS);
      s[b + R.target] = round(angle + wound);
      wind = Math.max(wind, Math.abs(wound) / PRESS_UNITS);
    }
    c.press = PRESS_LOAD * wind;
    if (wall) squeezeOut(c, wall);
    stopped = true;
  }
  return stopped;
}

/**
 * Clearing an overlap can push the ball against something else, such as a wall behind
 * it. Both must then be solved together, or the ball would be tossed between them.
 */
function resolveContacts(s: SimState, t: number): void {
  for (let n = 0; n < 4; n++) if (!resolveTouching(s, t)) return;
}

/** Resolves everything the ball touches at time t at once. Returns whether an overlap was cleared. */
function resolveTouching(s: SimState, t: number): boolean {
  touching = 0;
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    if (!canReach(rod, 0)) continue;
    for (let shape = 0; shape < shapeCount(rod); shape++) {
      touchShape(rod, shape, t);
      if (contact.gap < TOUCH) {
        const leg = shape >= BAR_SHAPES && (shape - BAR_SHAPES) % PART_COUNT < LEG_PARTS;
        addTouch(rod, FOOT_FRICTION, leg ? FOOT_BOUNCE : BODY_BOUNCE);
      }
    }
  }
  for (const solid of SOLIDS) {
    solidContact(solid, ball.x, ball.y, ball.z, contact);
    if (contact.gap < TOUCH) addTouch(-1, WALL_FRICTION, solid.bounce);
  }
  touchGround();
  if (contact.gap < TOUCH) addTouch(-1, TABLE_FRICTION, PITCH_BOUNCE);
  if (touching === 0) return false;

  let closing = false;
  for (let i = 0; i < touching; i++) closing ||= touches[i].closing > 0;
  if (closing) {
    before.vx = ball.vx;
    before.vy = ball.vy;
    before.vz = ball.vz;
    before.wx = ball.wx;
    before.wy = ball.wy;
    before.wz = ball.wz;
    // Each retry stops at least one more motion, and at most two rods can hold the ball.
    for (let attempt = 0; attempt < 5; attempt++) {
      beforeY.set(moveY);
      beforeA.set(moveA);
      findImpulses(t);
      if (attempt === 4 || !stopJammedRods(s, t)) break;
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
    limitSpeed();
    for (let i = 0; i < touching; i++) {
      const c = touches[i];
      if (c.rod < 0 && c.nz > 0.9 && c.normal > 0) supported = true;
    }
  }
  // Clears the rounding overlap of the sweep. It moves the ball without giving it speed.
  const { x, y, z } = ball;
  for (let i = 0; i < touching; i++) clearOverlap(touches[i]);
  return ball.x !== x || ball.y !== y || ball.z !== z;
}

function clearOverlap({ gap, nx, ny, nz }: Pick<Touch, 'gap' | 'nx' | 'ny' | 'nz'>): void {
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
function keepOutOfTable(): void {
  for (const solid of SOLIDS) {
    solidContact(solid, ball.x, ball.y, ball.z, contact);
    clearOverlap(contact);
  }
  touchGround();
  clearOverlap(contact);
}

const ballSpeed = () => sqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz);

function limitSpeed(): void {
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

/**
 * How far the tick can advance from t before the ball could touch anything.
 * Along a straight path the gap to a convex shape shrinks no faster than its
 * first derivative, and rotation moves no point of a figure faster than its arm.
 */
function safeAdvance(t: number): number {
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
  for (const solid of SOLIDS) {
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

/** Weight, and the slope of the raised corners for a ball that lies on them. */
function applyGravity(): void {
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
const inGoal = () =>
  Math.abs(ball.x) > FIELD_HALF_X && Math.abs(ball.y) < GOAL_HALF_Y && ball.z > 0 && ball.z < BAR_BOTTOM;

/** Air drag, and rolling resistance for a ball that rolls on something. */
function slowBall(): void {
  const speed = ballSpeed();
  if (speed > 0) {
    let loss = AIR_DRAG * speed * speed;
    if (inGoal()) loss += GOAL_DRAG * speed;
    const sx = ball.vx - BALL_R * ball.wy;
    const sy = ball.vy + BALL_R * ball.wx;
    const rolling = supported && sx * sx + sy * sy < ROLLING_SLIP * ROLLING_SLIP;
    if (rolling) loss += ROLL_FRICTION;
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
const outOfReach = () =>
  ball.z > 2 * BALL_R || RODS.every(({ x }) => Math.abs(ball.x - x) > BALL_REACH);

function moveBall(s: SimState): void {
  ball.x = toMm(s[S.ballX]);
  ball.y = toMm(s[S.ballY]);
  ball.z = toMm(s[S.ballZ]);
  ball.vx = toMm(s[S.ballVX]);
  ball.vy = toMm(s[S.ballVY]);
  ball.vz = toMm(s[S.ballVZ]);
  ball.wx = s[S.ballWX] / POS_ONE;
  ball.wy = s[S.ballWY] / POS_ONE;
  ball.wz = s[S.ballWZ] / POS_ONE;
  placeScore(s[S.score_team_1], s[S.score_team_2]);
  supported = false;
  applyGravity();

  let t = 0;
  // The last pass, at t = 1, only resolves contacts.
  for (;;) {
    resolveContacts(s, t);
    if (t === 1) break;
    const advance = safeAdvance(t);
    ball.x += ball.vx * advance;
    ball.y += ball.vy * advance;
    ball.z += ball.vz * advance;
    // Land on 1 exactly instead of leaving a rounding remainder.
    t = advance === 1 - t ? 1 : t + advance;
  }
  keepOutOfTable();
  slowBall();
  limitSpeed();

  const still = touching > 0 && ballSpeed() < STILL_SPEED;
  if (s[S.goalTimer] === 0) s[S.stranded] = still && outOfReach() ? s[S.stranded] + 1 : 0;
  storeRods(s);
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

function updateGoal(s: SimState): void {
  if (s[S.goalTimer] > 0) {
    s[S.goalTimer]--;
    if (s[S.goalTimer] === 0) {
      s[S.ballX] = s[S.spotX];
      s[S.ballY] = s[S.spotY];
      s[S.ballZ] = toUnits(BALL_R);
      s[S.ballVZ] = 0;
      s[S.ballVX] = 0;
      s[S.ballVY] = 0;
      s[S.ballWX] = 0;
      s[S.ballWY] = 0;
      s[S.ballWZ] = 0;
      s[S.stranded] = 0;
      clearFinishedMatch(s);
    }
    return;
  }
  const x = toMm(s[S.ballX]);
  const outside = Math.abs(x) > TABLE_HALF_X || Math.abs(toMm(s[S.ballY])) > TABLE_HALF_Y;
  if (outside || s[S.stranded] >= STRANDED_TICKS) {
    // Out of play: no goal, the ball just comes back to its spot.
    s[S.stranded] = 0;
    s[S.goalTimer] = GOAL_PAUSE_TICKS;
    return;
  }
  if (!inGoal()) return;
  const score = x > 0 ? S.score_team_1 : S.score_team_2;
  if (s[score] < MAX_SCORE) s[score]++;
  s[S.stranded] = 1;
  s[S.goalTimer] = GOAL_PAUSE_TICKS;
}

/** Advances the state by one tick, in place. */
export function step(s: SimState, input: TickInput): void {
  s[S.tick]++;
  const scored = s[S.goalTimer] > 0 && s[S.stranded] !== 0;
  const gliding = (GOAL_PAUSE_TICKS - s[S.goalTimer] - ROWS_STAY_TICKS) / ROWS_GLIDE_TICKS;
  if (scored && gliding >= 0 && gliding < 1) returnRods(s, gliding);
  else moveRods(s, input);
  moveBall(s);
  updateGoal(s);
}
