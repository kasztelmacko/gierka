import {
  BALL_R,
  CORNER_ACCEL,
  CORNER_X,
  CORNER_Y,
  FIELD_HALF_X,
  FOOT_FRICTION,
  FOOT_HALF_THICKNESS,
  GOAL_BACK_BOUNCE,
  GOAL_DRAG,
  GOAL_PAUSE_TICKS,
  LEG_LENGTH,
  PIN_NORMAL,
  RAD_PER_UNIT,
  RODS,
  ROD_COUNT,
  ROD_LEVEL_SPIN,
  ROD_MAX_ANGLE,
  TURN,
  SHOT_MERGE_TICKS,
  SHOT_MIN_SPEED,
  SLIDE_INPUT_ONE,
  SPIN_INPUT_SHIFT,
} from './constants.ts';
import { getTune } from './tune.ts';
import { createContact, figureContact, FIRST_GOAL_BACK, WALL_COUNT, wallContact } from './collision.ts';
import { I, type TickInput } from './input.ts';
import { clamp, cos, round, sin, sqrt } from './math.ts';
import { R, rodBase, S, type SimState, toMm, toUnits } from './state.ts';

/** Gaps below this count as touching, in mm. */
const TOUCH = 0.02;
/** Overlap that cannot be pushed out means the ball is jammed. */
const JAM = 0.3;
/**
 * Smallest advance, as a share of a tick. At top speed the ball and a foot close
 * by about 2 mm in that time, far less than the ball's radius, so nothing tunnels.
 */
const MIN_ADVANCE = 1 / 64;
/** Upper bound on the distance from a rod's axis to any point of its figures. */
const REACH = LEG_LENGTH + FOOT_HALF_THICKNESS;
/** After this many jams in one tick the leftover overlap waits for the next tick. */
const MAX_JAMS = 4;

// Scratch storage. Every value is written before it is read within one step, so
// none of it is hidden state.
const contact = createContact();
/** Pose of each rod at the start of the tick and its motion over the tick. */
const poseY = new Float64Array(ROD_COUNT);
const poseA = new Float64Array(ROD_COUNT);
const moveY = new Float64Array(ROD_COUNT);
const moveA = new Float64Array(ROD_COUNT);

function moveRods(s: SimState, input: TickInput): void {
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const b = rodBase(rod);
    const c = rod * I.size;

    const angle = s[b + R.angle];
    let target = s[b + R.target];
    let follow = getTune().rodFollow;
    if (input[c + I.hold] !== 0) {
      target += input[c + I.spin] * SPIN_INPUT_SHIFT;
    } else if (Math.abs(target - angle) <= ROD_LEVEL_SPIN) {
      const nearest = round(angle / TURN) * TURN;
      target = angle - clamp(angle - nearest, -ROD_LEVEL_SPIN, ROD_LEVEL_SPIN);
      follow = 1;
    }
    // Else the rod was let go in mid-swing and first finishes the swing.
    const maxSpin = getTune().rodMaxSpin;
    let spin = clamp(round((target - angle) * follow), -maxSpin, maxSpin);
    // Rounding would otherwise stop the rod a unit or two short.
    if (spin === 0) spin = target - angle;
    let next = angle + spin;
    // Keep the stored angle within two turns, without changing the pose.
    if (next > ROD_MAX_ANGLE || next < -ROD_MAX_ANGLE) {
      const shift = next > 0 ? -TURN : TURN;
      next += shift;
      target += shift;
    }
    s[b + R.target] = target;
    poseA[rod] = angle * RAD_PER_UNIT;
    moveA[rod] = spin * RAD_PER_UNIT;
    s[b + R.angle] = next;
    s[b + R.spin] = spin;

    const wanted =
      (clamp(input[c + I.slide], -SLIDE_INPUT_ONE, SLIDE_INPUT_ONE) / SLIDE_INPUT_ONE) *
      getTune().slideMax;
    const y = toMm(s[b + R.y]);
    // A rod slides at the speed it is asked for, so it follows the mouse closely.
    const { travel } = RODS[rod];
    const nextY = clamp(y + wanted, -travel, travel);
    const vy = nextY - y;
    poseY[rod] = y;
    moveY[rod] = vy;
    s[b + R.y] = toUnits(nextY);
    s[b + R.vy] = nextY === travel || nextY === -travel ? 0 : toUnits(vy);
  }
}

/** Stops a rod at the pose it has at time t of this tick. */
function blockSpin(s: SimState, rod: number, t: number): void {
  const a = poseA[rod] + moveA[rod] * t;
  const units = round(a / RAD_PER_UNIT);
  poseA[rod] = a;
  moveA[rod] = 0;
  const b = rodBase(rod);
  s[b + R.angle] = units;
  s[b + R.target] = units;
  s[b + R.spin] = 0;
}

function blockSlide(s: SimState, rod: number, t: number): void {
  const y = poseY[rod] + moveY[rod] * t;
  poseY[rod] = y;
  moveY[rod] = 0;
  const b = rodBase(rod);
  s[b + R.y] = toUnits(y);
  s[b + R.vy] = 0;
}

/** A fast ball kicks a held figure up. dir is the way the feet are pushed. */
function liftRod(s: SimState, rod: number, dir: number, amount: number): void {
  if (dir === 0 || amount === 0) return;
  const b = rodBase(rod);
  let angle = s[b + R.angle] + dir * amount;
  let target = s[b + R.target] + dir * amount;
  if (angle > ROD_MAX_ANGLE || angle < -ROD_MAX_ANGLE) {
    const shift = angle > 0 ? -TURN : TURN;
    angle += shift;
    target += shift;
  }
  s[b + R.angle] = angle;
  s[b + R.target] = target;
  poseA[rod] = angle * RAD_PER_UNIT;
  moveA[rod] = 0;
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

/** Ball position and velocity while a tick is being solved, in mm and mm/tick. */
const ball = { x: 0, y: 0, vx: 0, vy: 0 };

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

/** Bounces the ball off, or pins it under, a figure it touches at time t. */
function resolveFigure(
  s: SimState,
  rod: number,
  i: number,
  t: number,
  prevT: number,
  input: TickInput,
): void {
  touchFigure(rod, i, t);
  if (contact.gap >= TOUCH) return;
  const tune = getTune();
  const flat = sqrt(contact.nx * contact.nx + contact.ny * contact.ny);
  let spinN = (contact.spinX * contact.nx + contact.spinZ * contact.nz) * moveA[rod] * tune.mouseBall;
  if (flat < PIN_NORMAL && spinN > 0 && contact.nz < 0) {
    // The foot comes down on top of the ball: it is held, and dragged with the slide.
    blockSpin(s, rod, contact.gap < -TOUCH ? prevT : t);
    ball.vx = 0;
    ball.vy = moveY[rod] * tune.mouseBall;
    touchFigure(rod, i, t);
    if (contact.gap >= TOUCH) return;
    spinN = 0;
  }
  const { nx, ny } = contact;
  // Limits how far a steep contact can squirt the ball out.
  const h = flat < PIN_NORMAL ? PIN_NORMAL : flat;
  const ux = flat > 0 ? nx / flat : 1;
  const uy = flat > 0 ? ny / flat : 0;
  const slide = moveY[rod] * tune.mouseBall;
  const approach = ball.vx * nx + (ball.vy - slide) * ny - spinN;
  const held = input[rod * I.size + I.hold] !== 0;
  const trapSpeed = tune.trapRatio * tune.ballMaxSpeed;
  const incomingVx = ball.vx;
  if (approach < 0) {
    // A foot that is only sliding carries the ball at the slide speed. A bounce
    // would send a slow pass off faster than the mouse that made it. A held row
    // rebounds a fast ball. A free row takes most of the speed off.
    const ballN = ball.vx * nx + ball.vy * ny;
    const bounce =
      -approach > trapSpeed && (spinN > 0 || ballN < -trapSpeed)
        ? held
          ? tune.heldBounce
          : tune.freeBounce
        : 0;
    const push = (-(1 + bounce) * approach) / h;
    ball.vx += push * ux;
    ball.vy += push * uy;
    const slip =
      (slide - ball.vy) * ux - (contact.spinX * moveA[rod] * tune.mouseBall - ball.vx) * uy;
    const grip = clamp(slip * tune.footGrip, -FOOT_FRICTION * push, FOOT_FRICTION * push);
    ball.vx -= grip * uy;
    ball.vy += grip * ux;
    if (spinN <= 0) {
      const footN = slide * ny;
      const afterN = ball.vx * nx + ball.vy * ny;
      if (footN > afterN) {
        ball.vx += (footN - afterN) * nx;
        ball.vy += (footN - afterN) * ny;
      }
    }
    // A forward swing is the shot itself. Speed loss belongs to a block or a free row.
    if (spinN <= 0) {
      const keep = held ? tune.heldSpeedKeep : tune.freeSpeedKeep;
      ball.vx *= keep;
      ball.vy *= keep;
    }
    if (spinN > 0) {
      recordShot(s, rod, sqrt(ball.vx * ball.vx + ball.vy * ball.vy), moveA[rod]);
    }
    if (held && spinN <= 0 && -ballN > tune.liftRatio * tune.ballMaxSpeed) {
      const amount = round((tune.lift * -ballN) / (RAD_PER_UNIT * LEG_LENGTH));
      const dir = incomingVx === 0 ? (nx < 0 ? 1 : -1) : incomingVx > 0 ? 1 : -1;
      liftRod(s, rod, dir, amount);
    }
  }
  if (contact.gap < 0) {
    ball.x -= (contact.gap / h) * ux;
    ball.y -= (contact.gap / h) * uy;
  }
}

function resolveWall(wall: number): void {
  wallContact(wall, ball.x, ball.y, contact);
  if (contact.gap >= TOUCH) return;
  const { gap, nx, ny } = contact;
  if (gap < 0) {
    ball.x -= gap * nx;
    ball.y -= gap * ny;
  }
  const speedN = ball.vx * nx + ball.vy * ny;
  if (speedN < 0) {
    const tune = getTune();
    const bounce = wall >= FIRST_GOAL_BACK ? GOAL_BACK_BOUNCE : tune.wallBounce;
    ball.vx -= (1 + bounce) * speedN * nx;
    ball.vy -= (1 + bounce) * speedN * ny;
    if (wall < FIRST_GOAL_BACK) {
      ball.vx *= tune.wallSpeedKeep;
      ball.vy *= tune.wallSpeedKeep;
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
    if (!canReach(rod, getTune().ballMaxSpeed)) continue;
    for (let i = 0; i < RODS[rod].count; i++) {
      touchFigure(rod, i, t);
      const ratio = getTune().mouseBall;
      const along = ball.vx * contact.nx + (ball.vy - moveY[rod] * ratio) * contact.ny;
      const closing = Math.max(0, -along) + Math.abs(moveA[rod] * ratio) * REACH;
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

function moveBall(s: SimState, input: TickInput): void {
  ball.x = toMm(s[S.ballX]);
  ball.y = toMm(s[S.ballY]);
  ball.vx = toMm(s[S.ballVX]);
  ball.vy = toMm(s[S.ballVY]);

  let t = 0;
  let prevT = 0;
  let prevX = ball.x;
  let prevY = ball.y;
  let jams = 0;

  // The last pass, at t = 1, only resolves contacts.
  for (;;) {
    for (let rod = 0; rod < ROD_COUNT; rod++) {
      if (!canReach(rod, 0)) continue;
      for (let i = 0; i < RODS[rod].count; i++) resolveFigure(s, rod, i, t, prevT, input);
    }
    for (let wall = 0; wall < WALL_COUNT; wall++) resolveWall(wall);

    if (jams < MAX_JAMS && blockJammedRods(s, t, prevT)) {
      jams++;
      t = prevT;
      ball.x = prevX;
      ball.y = prevY;
      ball.vx = 0;
      ball.vy = 0;
      continue;
    }

    const speed = sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    const maxSpeed = getTune().ballMaxSpeed;
    if (speed > maxSpeed) {
      ball.vx *= maxSpeed / speed;
      ball.vy *= maxSpeed / speed;
    }
    if (t === 1) break;

    prevT = t;
    prevX = ball.x;
    prevY = ball.y;
    const advance = safeAdvance(t);
    ball.x += ball.vx * advance;
    ball.y += ball.vy * advance;
    // Land on 1 exactly instead of leaving a rounding remainder.
    t = advance === 1 - t ? 1 : t + advance;
  }

  const inGoal = Math.abs(ball.x) > FIELD_HALF_X;
  if (!inGoal && Math.abs(ball.x) > CORNER_X && Math.abs(ball.y) > CORNER_Y) {
    ball.vx -= ball.x > 0 ? CORNER_ACCEL : -CORNER_ACCEL;
    ball.vy -= ball.y > 0 ? CORNER_ACCEL : -CORNER_ACCEL;
  }
  const speed = sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
  if (speed > 0) {
    const tune = getTune();
    const drag = inGoal ? GOAL_DRAG : tune.rollDrag;
    const slower = Math.max(0, speed - tune.rollFriction - drag * speed) / speed;
    ball.vx *= slower;
    ball.vy *= slower;
  }

  s[S.ballX] = toUnits(ball.x);
  s[S.ballY] = toUnits(ball.y);
  s[S.ballVX] = toUnits(ball.vx);
  s[S.ballVY] = toUnits(ball.vy);
}

/**
 * A ball squeezed between a moving foot and something solid stops that foot, the
 * way it stops a real rod. Returns whether a rod was stopped.
 */
function blockJammedRods(s: SimState, t: number, prevT: number): boolean {
  let blocked = false;
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    if (!canReach(rod, 0)) continue;
    for (let i = 0; i < RODS[rod].count; i++) {
      if (moveA[rod] === 0 && moveY[rod] === 0) break;
      touchFigure(rod, i, t);
      if (contact.gap > -JAM) continue;
      const spinN = (contact.spinX * contact.nx + contact.spinZ * contact.nz) * moveA[rod];
      const slideN = moveY[rod] * contact.ny;
      if (spinN > 0) blockSpin(s, rod, prevT);
      if (slideN > 0) blockSlide(s, rod, prevT);
      if (spinN > 0 || slideN > 0) blocked = true;
    }
  }
  return blocked;
}

function updateGoal(s: SimState): void {
  if (s[S.goalTimer] > 0) {
    s[S.goalTimer]--;
    if (s[S.goalTimer] === 0) {
      s[S.ballX] = s[S.spotX];
      s[S.ballY] = s[S.spotY];
      s[S.ballVX] = 0;
      s[S.ballVY] = 0;
    }
    return;
  }
  const x = toMm(s[S.ballX]);
  if (Math.abs(x) <= FIELD_HALF_X + BALL_R) return;
  s[x > 0 ? S.scoreBlack : S.scoreGreen]++;
  s[S.goalTimer] = GOAL_PAUSE_TICKS;
}

/** Advances the state by one tick, in place. */
export function step(s: SimState, input: TickInput): void {
  s[S.tick]++;
  moveRods(s, input);
  moveBall(s, input);
  updateGoal(s);
}

/** Smallest gap between the ball and any figure, in mm. For tests and diagnostics. */
export function figureGap(s: SimState): number {
  let gap = Infinity;
  for (let rod = 0; rod < ROD_COUNT; rod++) {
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
