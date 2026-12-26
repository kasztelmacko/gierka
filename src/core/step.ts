import {
  AIR_DRAG,
  BALL_INERTIA,
  BALL_MAX_SPEED,
  BALL_R,
  BOUNCE_LOSS,
  CORNER_ACCEL,
  CORNER_X,
  CORNER_Y,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  FIGURE_INERTIA,
  FIGURE_MASS,
  FOOT_BOUNCE,
  FOOT_FRICTION,
  FOOT_HALF_THICKNESS,
  FREE_DRAG,
  FREE_SLIDE_FRICTION,
  FREE_SPIN_FRICTION,
  GOAL_BACK_BOUNCE,
  GOAL_DEPTH,
  GOAL_DRAG,
  GOAL_HALF_Y,
  GOAL_PAUSE_TICKS,
  GRAVITY,
  LEG_LENGTH,
  MAX_SCORE,
  PIVOT_FRICTION,
  POS_ONE,
  PRESS_LOAD,
  PRESS_TRAVEL,
  RAD_PER_UNIT,
  ROD_COUNT,
  ROD_MAX_ANGLE,
  ROD_MAX_SPIN,
  RODS,
  ROLL_FRICTION,
  SHAFT_INERTIA,
  SHAFT_MASS,
  SHOT_MERGE_TICKS,
  SHOT_MIN_SPEED,
  SLIDE_INPUT_ONE,
  SLIDE_MAX,
  SPIN_INPUT_SHIFT,
  TABLE_FRICTION,
  TURN,
  WALL_BOUNCE,
  WALL_FRICTION,
} from './constants.ts';
import { createContact, figureContact, FIRST_GOAL_BACK, WALL_COUNT, wallContact } from './collision.ts';
import { I, type TickInput } from './input.ts';
import { clamp, cos, round, sin, sqrt } from './math.ts';
import { R, rodBase, S, type SimState, toMm, toUnits } from './state.ts';

/** Gaps below this count as touching, in mm. */
const TOUCH = 0.02;
/**
 * Smallest advance, as a share of a tick. At top speed the ball and a foot close
 * by about 2 mm in that time, far less than the ball's radius, so nothing tunnels.
 */
const MIN_ADVANCE = 1 / 64;
/** Upper bound on the distance from a rod's axis to any point of its figures. */
const REACH = LEG_LENGTH + FOOT_HALF_THICKNESS;
/** Passes over all touching contacts. A ball in a narrow wedge needs the most. */
const SOLVER_PASSES = 60;
const SOLVED = 1e-7;
/** Below this horizontal share of the normal the ball is under the sole, not beside it. */
const UNDER_SOLE = 0.45;
const PRESS_UNITS = PRESS_TRAVEL / LEG_LENGTH / RAD_PER_UNIT;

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

/** Speed left after one tick of constant plus speed-dependent friction. */
function brake(v: number, constant: number): number {
  const slower = Math.max(0, Math.abs(v) * (1 - FREE_DRAG) - constant);
  return v < 0 ? -slower : slower;
}

/**
 * A held rod goes exactly where the mouse puts it. A rod nobody holds keeps its
 * momentum and is slowed only by its bearings.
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
      target += input[c + I.spin] * SPIN_INPUT_SHIFT;
      spin = clamp(target - angle, -ROD_MAX_SPIN, ROD_MAX_SPIN);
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
    const vy = held
      ? (slide / SLIDE_INPUT_ONE) * SLIDE_MAX
      : brake(toMm(s[b + R.vy]), FREE_SLIDE_FRICTION);
    poseY[rod] = y;
    moveY[rod] = clamp(y + vy, -travel, travel) - y;
    s[b + R.held] = held ? 1 : 0;
  }
}

/** Writes the pose and velocity the tick left on each rod. */
function storeRods(s: SimState): void {
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const b = rodBase(rod);
    const { travel } = RODS[rod];
    const y = clamp(poseY[rod] + moveY[rod], -travel, travel);
    s[b + R.y] = toUnits(y);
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

function recordShot(s: SimState, rod: number, speed: number, spin: number): void {
  if (speed < SHOT_MIN_SPEED) return;
  const units = toUnits(speed);
  const merge = s[S.shotRod] === rod && s[S.tick] - s[S.shotTick] < SHOT_MERGE_TICKS;
  if (s[S.shotCount] > 0 && merge) {
    if (units <= s[S.shotSpeed]) return;
  } else {
    s[S.shotCount]++;
    s[S.shotTick] = s[S.tick];
    s[S.shotRod] = rod;
  }
  s[S.shotSpeed] = units;
  s[S.shotSpin] = round(spin / RAD_PER_UNIT);
}

/**
 * Ball position, velocity and spin while a tick is being solved, in mm, mm/tick
 * and rad/tick. vz only lives inside the contact solver: the ball stays on the pitch.
 */
const ball = { x: 0, y: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };

/** Measures the ball against figure i of a rod at time t of the tick. */
function touchFigure(rod: number, i: number, t: number): void {
  const { x, count, spacing } = RODS[rod];
  const angle = poseA[rod] + moveA[rod] * t;
  const figY = poseY[rod] + moveY[rod] * t + (i - (count - 1) / 2) * spacing;
  figureContact(ball.x - x, ball.y - figY, sin(angle), cos(angle), contact);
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
  normal: number;
  fx: number;
  fy: number;
  fz: number;
}

const touches: Touch[] = [];
let touching = 0;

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
  c.press = 0;
  c.closing = Math.max(0, -normalSpeed(c));
  let hit = c.closing;
  if (rod >= 0 && heldRod[rod] !== 0) {
    // The hand drives a held foot, so the foot's own motion is passed on one to
    // one and only the speed the ball brings along bounces.
    hit = Math.min(hit, Math.max(0, -(ball.vx * nx + ball.vy * ny)));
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

/** The pitch under the ball. It carries whatever load the other contacts press on it. */
const pitch: Touch = {
  rod: -1, gap: 0, nx: 0, ny: 0, nz: 1, spinX: 0, spinZ: 0, friction: TABLE_FRICTION,
  closing: 0, bounce: 0, press: 0, normal: 0, fx: 0, fy: 0, fz: 0,
};

const before = { vx: 0, vy: 0, wx: 0, wy: 0, wz: 0 };
const beforeY = new Float64Array(ROD_COUNT);
const beforeA = new Float64Array(ROD_COUNT);

function findImpulses(t: number): void {
  for (let i = 0; i < touching; i++) {
    const c = touches[i];
    c.normal = c.fx = c.fy = c.fz = 0;
  }
  pitch.normal = pitch.fx = pitch.fy = pitch.fz = 0;
  for (let pass = 0; pass < SOLVER_PASSES; pass++) {
    let change = 0;
    for (let i = 0; i < touching; i++) {
      change += solveNormal(touches[i], t);
      change += solveFriction(touches[i], t);
    }
    // The ball is kept on the pitch, so this normal impulse may point either way.
    const j = -ball.vz;
    pitch.normal += j;
    ball.vz = 0;
    change += Math.abs(j) + solveFriction(pitch, t);
    if (change < SOLVED) break;
  }
  ball.vz = 0;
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
    if (rest < 0.001 || rest < 0.02 * c.closing) continue;
    const lever = c.spinX * c.nx + c.spinZ * c.nz;
    const turn = lever * moveA[c.rod];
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
    if (stopTurn || lifted) {
      // The turn the mouse asks for and the ball prevents is the hand pressing on it.
      const b = rodBase(c.rod);
      const angle = round((poseA[c.rod] + moveA[c.rod]) / RAD_PER_UNIT);
      const wound = clamp(s[b + R.target] - angle, -PRESS_UNITS, PRESS_UNITS);
      s[b + R.target] = round(angle + wound);
      c.press = (PRESS_LOAD * Math.abs(wound)) / PRESS_UNITS;
    }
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
    for (let i = 0; i < RODS[rod].count; i++) {
      touchFigure(rod, i, t);
      if (contact.gap < TOUCH) addTouch(rod, FOOT_FRICTION, FOOT_BOUNCE);
    }
  }
  for (let wall = 0; wall < WALL_COUNT; wall++) {
    wallContact(wall, ball.x, ball.y, contact);
    if (contact.gap >= TOUCH) continue;
    addTouch(-1, WALL_FRICTION, wall >= FIRST_GOAL_BACK ? GOAL_BACK_BOUNCE : WALL_BOUNCE);
  }
  if (touching === 0) return false;

  let closing = false;
  for (let i = 0; i < touching; i++) closing ||= touches[i].closing > 0;
  if (closing) {
    before.vx = ball.vx;
    before.vy = ball.vy;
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
      ball.wx = before.wx;
      ball.wy = before.wy;
      ball.wz = before.wz;
      for (let rod = 0; rod < ROD_COUNT; rod++) {
        if (heldRod[rod] === 0) setMotion(rod, beforeY[rod], beforeA[rod], t);
      }
    }
    limitSpeed();
    const speed = sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    for (let i = 0; i < touching; i++) {
      const c = touches[i];
      if (c.rod >= 0 && c.normal > 0) recordShot(s, c.rod, speed, moveA[c.rod]);
    }
  }
  // Clears the rounding overlap of the sweep. It moves the ball without giving it speed.
  const { x, y } = ball;
  for (let i = 0; i < touching; i++) clearOverlap(touches[i]);
  return ball.x !== x || ball.y !== y;
}

function clearOverlap({ gap, nx, ny }: { gap: number; nx: number; ny: number }): void {
  if (gap >= 0) return;
  const flat = sqrt(nx * nx + ny * ny);
  // A ball under the sole is held there. Shoving it sideways would not clear it.
  if (flat < UNDER_SOLE) return;
  ball.x -= (gap * nx) / (flat * flat);
  ball.y -= (gap * ny) / (flat * flat);
}

function limitSpeed(): void {
  const speed = sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
  if (speed <= BALL_MAX_SPEED) return;
  const keep = BALL_MAX_SPEED / speed;
  ball.vx *= keep;
  ball.vy *= keep;
  ball.wx *= keep;
  ball.wy *= keep;
  ball.wz *= keep;
}

/** Keeps a ball that was placed back in reach from being left through a wall. */
function keepOnTable(): void {
  const wide = Math.abs(ball.y) > GOAL_HALF_Y - BALL_R;
  const maxX = (wide ? FIELD_HALF_X : FIELD_HALF_X + GOAL_DEPTH) - BALL_R;
  if (ball.x > maxX) ball.x = maxX;
  if (ball.x < -maxX) ball.x = -maxX;
  const maxY = (Math.abs(ball.x) > FIELD_HALF_X ? GOAL_HALF_Y : FIELD_HALF_Y) - BALL_R;
  if (ball.y > maxY) ball.y = maxY;
  if (ball.y < -maxY) ball.y = -maxY;
}

/** Pushes the ball out of figures and walls without giving it a new hit. */
function separateOverlap(): void {
  for (let n = 0; n < 4; n++) {
    for (let rod = 0; rod < ROD_COUNT; rod++) {
      if (!canReach(rod, 0)) continue;
      for (let i = 0; i < RODS[rod].count; i++) {
        touchFigure(rod, i, 1);
        clearOverlap(contact);
      }
    }
    for (let wall = 0; wall < WALL_COUNT; wall++) {
      wallContact(wall, ball.x, ball.y, contact);
      clearOverlap(contact);
    }
  }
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
    for (let i = 0; i < RODS[rod].count; i++) {
      touchFigure(rod, i, t);
      const along = ball.vx * contact.nx + (ball.vy - moveY[rod]) * contact.ny;
      const closing = Math.max(0, -along) + Math.abs(moveA[rod]) * REACH;
      if (closing > 0) advance = Math.min(advance, contact.gap / closing);
    }
  }
  for (let wall = 0; wall < WALL_COUNT; wall++) {
    wallContact(wall, ball.x, ball.y, contact);
    const closing = -(ball.vx * contact.nx + ball.vy * contact.ny);
    if (closing > 0) advance = Math.min(advance, contact.gap / closing);
  }
  return Math.min(Math.max(advance, MIN_ADVANCE), 1 - t);
}

/**
 * One tick of the pitch and the air on the ball. Sliding friction acts on the
 * point that touches the pitch until the ball rolls; then only rolling resistance is left.
 */
function rollBall(): void {
  const inGoal = Math.abs(ball.x) > FIELD_HALF_X;
  if (!inGoal && Math.abs(ball.x) > CORNER_X && Math.abs(ball.y) > CORNER_Y) {
    ball.vx -= ball.x > 0 ? CORNER_ACCEL : -CORNER_ACCEL;
    ball.vy -= ball.y > 0 ? CORNER_ACCEL : -CORNER_ACCEL;
  }

  const sx = ball.vx - BALL_R * ball.wy;
  const sy = ball.vy + BALL_R * ball.wx;
  const slip = sqrt(sx * sx + sy * sy);
  const toRoll = slip / (1 + (BALL_R * BALL_R) / BALL_INERTIA);
  const grip = Math.min(toRoll, TABLE_FRICTION * GRAVITY);
  if (slip > 0) {
    const jx = (grip * sx) / slip;
    const jy = (grip * sy) / slip;
    ball.vx -= jx;
    ball.vy -= jy;
    ball.wx -= (BALL_R * jy) / BALL_INERTIA;
    ball.wy += (BALL_R * jx) / BALL_INERTIA;
  }

  const speed = sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
  if (speed > 0) {
    let loss = AIR_DRAG * speed * speed;
    if (inGoal) loss += GOAL_DRAG * speed;
    const rolling = grip === toRoll;
    if (rolling) loss += ROLL_FRICTION;
    const keep = Math.max(0, speed - loss) / speed;
    ball.vx *= keep;
    ball.vy *= keep;
    if (rolling) {
      ball.wx *= keep;
      ball.wy *= keep;
    }
  }
  const pivot = Math.max(0, Math.abs(ball.wz) - PIVOT_FRICTION);
  ball.wz = ball.wz < 0 ? -pivot : pivot;
}

function moveBall(s: SimState): void {
  ball.x = toMm(s[S.ballX]);
  ball.y = toMm(s[S.ballY]);
  ball.vx = toMm(s[S.ballVX]);
  ball.vy = toMm(s[S.ballVY]);
  ball.vz = 0;
  ball.wx = s[S.ballWX] / POS_ONE;
  ball.wy = s[S.ballWY] / POS_ONE;
  ball.wz = s[S.ballWZ] / POS_ONE;

  let t = 0;
  // The last pass, at t = 1, only resolves contacts.
  for (;;) {
    resolveContacts(s, t);
    if (t === 1) break;
    const advance = safeAdvance(t);
    ball.x += ball.vx * advance;
    ball.y += ball.vy * advance;
    // Land on 1 exactly instead of leaving a rounding remainder.
    t = advance === 1 - t ? 1 : t + advance;
  }

  const placedX = ball.x;
  const placedY = ball.y;
  keepOnTable();
  if (ball.x !== placedX || ball.y !== placedY) separateOverlap();
  rollBall();
  limitSpeed();

  storeRods(s);
  s[S.ballX] = toUnits(ball.x);
  s[S.ballY] = toUnits(ball.y);
  s[S.ballVX] = toUnits(ball.vx);
  s[S.ballVY] = toUnits(ball.vy);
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
      s[S.ballVX] = 0;
      s[S.ballVY] = 0;
      s[S.ballWX] = 0;
      s[S.ballWY] = 0;
      s[S.ballWZ] = 0;
      if (s[S.score_team_1] >= MAX_SCORE || s[S.score_team_2] >= MAX_SCORE) {
        s[S.score_team_1] = 0;
        s[S.score_team_2] = 0;
      }
    }
    return;
  }
  const x = toMm(s[S.ballX]);
  if (Math.abs(x) <= FIELD_HALF_X + BALL_R) return;
  const score = x > 0 ? S.score_team_1 : S.score_team_2;
  if (s[score] < MAX_SCORE) s[score]++;
  s[S.goalTimer] = GOAL_PAUSE_TICKS;
}

/** Advances the state by one tick, in place. */
export function step(s: SimState, input: TickInput): void {
  s[S.tick]++;
  moveRods(s, input);
  moveBall(s);
  updateGoal(s);
}

/** Smallest gap between the ball and any figure, or those of one rod, in mm. For tests. */
export function figureGap(s: SimState, only?: number): number {
  let gap = Infinity;
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    if (only !== undefined && rod !== only) continue;
    const { x, count, spacing } = RODS[rod];
    const angle = s[rodBase(rod) + R.angle] * RAD_PER_UNIT;
    for (let i = 0; i < count; i++) {
      const figY = toMm(s[rodBase(rod) + R.y]) + (i - (count - 1) / 2) * spacing;
      figureContact(
        toMm(s[S.ballX]) - x,
        toMm(s[S.ballY]) - figY,
        sin(angle),
        cos(angle),
        contact,
      );
      gap = Math.min(gap, contact.gap);
    }
  }
  return gap;
}
