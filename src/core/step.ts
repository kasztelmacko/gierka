import {
  BALL_R,
  CORNER_ACCEL,
  CORNER_X,
  CORNER_Y,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  GOAL_DEPTH,
  GOAL_HALF_Y,
  BALL_MAX_SPEED,
  FOOT_BOUNCE,
  FOOT_FRICTION,
  FOOT_GRIP,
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
  ROD_MAX_SPIN,
  ROLL_DRAG,
  ROLL_FRICTION,
  TURN,
  SHOT_MERGE_TICKS,
  SHOT_MIN_SPEED,
  SLIDE_INPUT_ONE,
  SLIDE_MAX,
  SPIN_INPUT_SHIFT,
  TICK_RATE,
  TRAP_SPEED,
  WALL_BOUNCE,
  WALL_SPEED_KEEP,
} from './constants.ts';
import { DEFAULT_TUNE, getTune } from './tune.ts';
import { createContact, figureContact, FIRST_GOAL_BACK, WALL_COUNT, wallContact } from './collision.ts';
import { I, type TickInput } from './input.ts';
import { clamp, cos, PI, round, sin, sqrt } from './math.ts';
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
/** A figure tilted less than this still meets the ball with a speed transfer. */
const SMALL_TILT = (35 * PI) / 180;

// Scratch storage. Every value is written before it is read within one step, so
// none of it is hidden state.
const contact = createContact();
/** Pose of each rod at the start of the tick and its motion over the tick. */
const poseY = new Float64Array(ROD_COUNT);
const poseA = new Float64Array(ROD_COUNT);
const moveY = new Float64Array(ROD_COUNT);
const moveA = new Float64Array(ROD_COUNT);
/** When set, only this rod, and optionally one figure, can touch the ball. */
let scopeRod = -1;
let scopeFigure = -1;
let scopeFigures = true;

function figureInScope(rod: number, i: number): boolean {
  if (!scopeFigures) return false;
  if (scopeRod < 0) return true;
  return rod === scopeRod && (scopeFigure < 0 || i === scopeFigure);
}

function moveRods(s: SimState, input: TickInput): void {
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const b = rodBase(rod);
    const c = rod * I.size;

    const angle = s[b + R.angle];
    let target = s[b + R.target];
    // A held rod turns as far as the mouse asked this tick, so left and right stay 1:1.
    let follow = 1;
    if (input[c + I.hold] !== 0) {
      target += input[c + I.spin] * SPIN_INPUT_SHIFT;
    } else if (Math.abs(target - angle) <= ROD_LEVEL_SPIN) {
      const nearest = round(angle / TURN) * TURN;
      target = angle - clamp(angle - nearest, -ROD_LEVEL_SPIN, ROD_LEVEL_SPIN);
    }
    // Else the rod was let go short of the mouse target and first finishes that turn.
    let spin = clamp(round((target - angle) * follow), -ROD_MAX_SPIN, ROD_MAX_SPIN);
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
      SLIDE_MAX;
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

function recordShot(s: SimState, rod: number, speed: number, spin: number): void {
  if (speed < SHOT_MIN_SPEED) return;
  const units = toUnits(speed * (getTune().maxSpeed / DEFAULT_TUNE.maxSpeed));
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

/** Chosen top speed divided by the 20 m/s physics world. */
function ballScale(): number {
  const scale = getTune().maxSpeed / DEFAULT_TUNE.maxSpeed;
  return scale > 0 ? scale : 1;
}

/** Rod travel stays in real millimetres. Internal ball speed is the 20 m/s world. */
function fromRod(speed: number): number {
  return speed / ballScale();
}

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
): void {
  touchFigure(rod, i, t);
  if (contact.gap >= TOUCH) return;
  const ratio = getTune().mouseBall;
  const scale = ballScale();
  const flat = sqrt(contact.nx * contact.nx + contact.ny * contact.ny);
  const spinReal = (contact.spinX * contact.nx + contact.spinZ * contact.nz) * moveA[rod] * ratio;
  let spinN = fromRod(spinReal);
  if (flat < PIN_NORMAL && spinN > 0 && contact.nz < 0) {
    // The foot comes down on top of the ball: it is held, and dragged with the slide.
    blockSpin(s, rod, contact.gap < -TOUCH ? prevT : t);
    ball.vx = 0;
    ball.vy = fromRod(moveY[rod] * ratio);
    touchFigure(rod, i, t);
    if (contact.gap >= TOUCH) return;
    spinN = 0;
  }
  const { nx, ny } = contact;
  // Limits how far a steep contact can squirt the ball out.
  const h = flat < PIN_NORMAL ? PIN_NORMAL : flat;
  const ux = flat > 0 ? nx / flat : 1;
  const uy = flat > 0 ? ny / flat : 0;
  const slideReal = moveY[rod] * ratio;
  const slide = fromRod(slideReal);
  const approach = ball.vx * nx + (ball.vy - slide) * ny - spinN;
  const footSpeed = Math.abs(moveA[rod]) * LEG_LENGTH * ratio;
  const ballN = ball.vx * nx + ball.vy * ny;
  const angleNow = poseA[rod] + moveA[rod] * t;
  // The ball is held only on the face, and only while the figure is near upright.
  const hold =
    Math.abs(ny) < PIN_NORMAL && Math.abs(cos(angleNow)) >= cos(SMALL_TILT);
  const slowBall = Math.abs(ballN) * scale <= TRAP_SPEED;
  const shooting = spinN > 0 && footSpeed >= TRAP_SPEED;
  if (hold && !shooting && slowBall && footSpeed < SHOT_MIN_SPEED) {
    // In front of the body, moving the figure moves the ball with it.
    ball.vx = fromRod(moveA[rod] * LEG_LENGTH * ratio);
    ball.vy = slide;
  } else if (approach < 0) {
    if (shooting) {
      if (hold && footSpeed < SHOT_MIN_SPEED) {
        // A small tilt and a slight touch give the ball the same linear mouse
        // travel as a slide. A faster swing still shoots.
        ball.vx = fromRod(moveA[rod] * LEG_LENGTH * ratio);
        ball.vy = slide;
      } else {
        // A harder swing leaves along the contact, so a corner sends the ball
        // that way and a flat foot sends it straight on. Speed follows the foot.
        // Shot speed stays in the 20 m/s world, then the tick scales it back.
        const footVx = moveA[rod] >= 0 ? footSpeed : -footSpeed;
        let out = footVx * nx + slideReal * ny;
        if (out < 0) out = 0;
        ball.vx = out * nx;
        ball.vy = out * ny + slideReal;
      }
      recordShot(s, rod, sqrt(ball.vx * ball.vx + ball.vy * ball.vy), moveA[rod]);
    } else if (!(Math.abs(ny) >= PIN_NORMAL && Math.abs(slideReal) > 0 && slowBall)) {
      // A ball that flies into a still or sliding foot faster than trap speed rebounds.
      // A slow ball beside the figure is not carried: the slide slips past it.
      const incomingX = ball.vx;
      const bounce =
        -approach * scale > TRAP_SPEED && ballN * scale < -TRAP_SPEED ? FOOT_BOUNCE : 0;
      const push = (-(1 + bounce) * approach) / h;
      ball.vx += push * ux;
      ball.vy += push * uy;
      const spinAlong = fromRod(contact.spinX * moveA[rod] * ratio);
      const slip = (slide - ball.vy) * ux - (spinAlong - ball.vx) * uy;
      const grip = clamp(slip * FOOT_GRIP, -FOOT_FRICTION * push, FOOT_FRICTION * push);
      ball.vx -= grip * uy;
      ball.vy += grip * ux;
      if (hold) {
        const footN = slide * ny;
        const afterN = ball.vx * nx + ball.vy * ny;
        if (footN > afterN) {
          ball.vx += (footN - afterN) * nx;
          ball.vy += (footN - afterN) * ny;
        }
      }
      if (Math.abs(slideReal) >= TRAP_SPEED) {
        const squirt = 0.25 * Math.abs(slide);
        if (Math.abs(incomingX) <= squirt) {
          if (ball.vx > squirt) ball.vx = squirt;
          if (ball.vx < -squirt) ball.vx = -squirt;
        }
      }
    }
  }
  if (contact.gap < 0) {
    if (!hold && Math.abs(ny) >= PIN_NORMAL && Math.abs(slideReal) > 0 && slowBall && !againstWall(slideReal)) {
      slipBeside(rod, i, t);
    } else {
      ball.x -= (contact.gap / h) * ux;
      ball.y -= (contact.gap / h) * uy;
    }
  }
}

/** True when a slide is pushing the ball into the side wall. */
function againstWall(slideReal: number): boolean {
  const room = FIELD_HALF_Y - BALL_R - 40;
  return (slideReal > 0 && ball.y > room) || (slideReal < 0 && ball.y < -room);
}

/** Moves a slow ball off the side of a sliding figure, so the rod can pass it. */
function slipBeside(rod: number, i: number, t: number): void {
  const side = ball.x >= RODS[rod].x ? 1 : -1;
  for (let n = 0; n < 24; n++) {
    touchFigure(rod, i, t);
    // Leave the ball past the face, so the sliding figure can pass it.
    if (contact.gap >= 2) return;
    ball.x += side * Math.max(1, 2 - contact.gap);
  }
}

/** Gap from the ball to one figure at a pose. Overwrites the shared contact. */
function gapAt(rod: number, angle: number, figY: number, bx: number, by: number): number {
  figureContact(bx - RODS[rod].x, by - figY, sin(angle), cos(angle), contact);
  return contact.gap;
}

function figureY(rod: number, i: number): number {
  const { count, spacing } = RODS[rod];
  return poseY[rod] + moveY[rod] + (i - (count - 1) / 2) * spacing;
}

/** Furthest the ball centre can sit from the rod and still touch this pose, in mm. */
function poseReach(rod: number, angle: number, figY: number, sign: number): number {
  let lo = 0;
  let hi = REACH + BALL_R;
  for (let n = 0; n < 20; n++) {
    const mid = (lo + hi) / 2;
    if (gapAt(rod, angle, figY, RODS[rod].x + sign * mid, ball.y) <= TOUCH) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** True when turning on from this angle still meets the ball. */
function touchesAhead(rod: number, angle: number, dir: number, figY: number): boolean {
  const stepA = PI / 360;
  for (let k = 1; k <= 160; k++) {
    if (gapAt(rod, angle + dir * k * stepA, figY, ball.x, ball.y) <= TOUCH) return true;
  }
  return false;
}

/**
 * A gentle turn controls the ball only while the figure can still touch it.
 * The loss angle is where that contact ends. Past it the ball is left at the
 * last place the body could reach, and it is not kicked further out.
 */
function releaseLostRange(): void {
  const ratio = getTune().mouseBall;
  const speed = sqrt(ball.vx * ball.vx + ball.vy * ball.vy) * ballScale();
  if (speed >= SHOT_MIN_SPEED) return;

  for (let rod = 0; rod < ROD_COUNT; rod++) {
    if (moveA[rod] === 0) continue;
    const footSpeed = Math.abs(moveA[rod]) * LEG_LENGTH * ratio;
    if (footSpeed >= SHOT_MIN_SPEED) continue;
    if (!canReach(rod, 4)) continue;
    const angle = poseA[rod] + moveA[rod];
    const dir = moveA[rod] > 0 ? 1 : -1;
    const sign = ball.x >= RODS[rod].x ? 1 : -1;
    if (sign * ball.vx <= 0) continue;

    for (let i = 0; i < RODS[rod].count; i++) {
      if (!figureInScope(rod, i)) continue;
      const figY = figureY(rod, i);
      const gap = gapAt(rod, angle, figY, ball.x, ball.y);
      if (gap <= TOUCH || gap >= 3) continue;

      if (touchesAhead(rod, angle, dir, figY)) {
        // The ball slipped off this pose, but a further turn can still touch it.
        const reach = poseReach(rod, angle, figY, sign);
        if (reach <= 0) continue;
        // Stay a hair inside the pose, so the next tick still counts as a touch.
        ball.x = RODS[rod].x + sign * Math.max(0, reach - TOUCH);
        touchFigure(rod, i, 1);
        ball.vx = fromRod(moveA[rod] * LEG_LENGTH * ratio);
        return;
      }

      // This turn has passed every pose that can touch the ball.
      let far = 0;
      const stepA = PI / 180;
      for (let k = -30; k <= 80; k++) {
        const reach = poseReach(rod, k * stepA, figY, sign);
        if (reach > far) far = reach;
      }
      // No pose reaches this height, so the ball left beside the figure.
      // Pulling it onto the rod would jump it across the table.
      if (far <= 0) continue;
      const out = sign * (ball.x - RODS[rod].x);
      // Leave the ball inside the range, so a later swing can still meet it.
      const kept = Math.max(0, far - TOUCH);
      if (out > kept) ball.x = RODS[rod].x + sign * kept;
      ball.vx = 0;
      return;
    }
  }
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
        if (!figureInScope(rod, i)) continue;
        touchFigure(rod, i, 1);
        if (contact.gap >= 0) continue;
        const flat = sqrt(contact.nx * contact.nx + contact.ny * contact.ny);
        const h = flat < PIN_NORMAL ? PIN_NORMAL : flat;
        const ux = flat > 0 ? contact.nx / flat : 1;
        const uy = flat > 0 ? contact.ny / flat : 0;
        ball.x -= (contact.gap / h) * ux;
        ball.y -= (contact.gap / h) * uy;
      }
    }
    for (let wall = 0; wall < WALL_COUNT; wall++) {
      wallContact(wall, ball.x, ball.y, contact);
      if (contact.gap >= 0) continue;
      ball.x -= contact.gap * contact.nx;
      ball.y -= contact.gap * contact.ny;
    }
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
    const bounce = wall >= FIRST_GOAL_BACK ? GOAL_BACK_BOUNCE : WALL_BOUNCE;
    ball.vx -= (1 + bounce) * speedN * nx;
    ball.vy -= (1 + bounce) * speedN * ny;
    if (wall < FIRST_GOAL_BACK) {
      ball.vx *= WALL_SPEED_KEEP;
      ball.vy *= WALL_SPEED_KEEP;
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
      if (!figureInScope(rod, i)) continue;
      touchFigure(rod, i, t);
      const ratio = getTune().mouseBall;
      const scale = getTune().maxSpeed / DEFAULT_TUNE.maxSpeed;
      const along = ball.vx * scale * contact.nx + (ball.vy * scale - moveY[rod] * ratio) * contact.ny;
      const closing = Math.max(0, -along) + Math.abs(moveA[rod] * ratio) * REACH;
      if (closing > 0) advance = Math.min(advance, contact.gap / closing);
    }
  }
  for (let wall = 0; wall < WALL_COUNT; wall++) {
    wallContact(wall, ball.x, ball.y, contact);
    const scale = getTune().maxSpeed / DEFAULT_TUNE.maxSpeed;
    const closing = -(ball.vx * scale * contact.nx + ball.vy * scale * contact.ny);
    if (closing > 0) advance = Math.min(advance, contact.gap / closing);
  }
  return Math.min(Math.max(advance, MIN_ADVANCE), 1 - t);
}

function moveBall(s: SimState): void {
  ball.x = toMm(s[S.ballX]);
  ball.y = toMm(s[S.ballY]);
  // Stored speed is already scaled into the chosen range. Physics runs in the
  // default 0 to 20 m/s world, then the result is scaled back.
  const scale = getTune().maxSpeed / DEFAULT_TUNE.maxSpeed;
  ball.vx = toMm(s[S.ballVX]) / scale;
  ball.vy = toMm(s[S.ballVY]) / scale;

  let t = 0;
  let prevT = 0;
  let prevX = ball.x;
  let prevY = ball.y;
  let jams = 0;

  // The last pass, at t = 1, only resolves contacts.
  for (;;) {
    for (let rod = 0; rod < ROD_COUNT; rod++) {
      if (!canReach(rod, 0)) continue;
      for (let i = 0; i < RODS[rod].count; i++) {
        if (figureInScope(rod, i)) resolveFigure(s, rod, i, t, prevT);
      }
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
    const maxSpeed = BALL_MAX_SPEED;
    if (speed > maxSpeed) {
      ball.vx *= maxSpeed / speed;
      ball.vy *= maxSpeed / speed;
    }
    if (t === 1) break;

    prevT = t;
    prevX = ball.x;
    prevY = ball.y;
    const advance = safeAdvance(t);
    // Contacts stay in the 0 to 20 world. The ball itself travels at the scaled speed.
    ball.x += ball.vx * scale * advance;
    ball.y += ball.vy * scale * advance;
    // Land on 1 exactly instead of leaving a rounding remainder.
    t = advance === 1 - t ? 1 : t + advance;
  }

  const inGoal = Math.abs(ball.x) > FIELD_HALF_X;
  if (!inGoal && Math.abs(ball.x) > CORNER_X && Math.abs(ball.y) > CORNER_Y) {
    ball.vx -= ball.x > 0 ? CORNER_ACCEL : -CORNER_ACCEL;
    ball.vy -= ball.y > 0 ? CORNER_ACCEL : -CORNER_ACCEL;
  }
  const placedX = ball.x;
  const placedY = ball.y;
  releaseLostRange();
  keepOnTable();
  if (ball.x !== placedX || ball.y !== placedY) separateOverlap();

  const speed = sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
  if (speed > 0) {
    const drag = inGoal ? GOAL_DRAG : ROLL_DRAG;
    const slower = Math.max(0, speed - ROLL_FRICTION - drag * speed) / speed;
    ball.vx *= slower;
    ball.vy *= slower;
  }

  s[S.ballX] = toUnits(ball.x);
  s[S.ballY] = toUnits(ball.y);
  const outScale = getTune().maxSpeed / DEFAULT_TUNE.maxSpeed;
  let vx = ball.vx * outScale;
  let vy = ball.vy * outScale;
  const scaled = sqrt(vx * vx + vy * vy);
  const cap = (getTune().maxSpeed * 1000) / TICK_RATE;
  if (scaled > cap) {
    vx *= cap / scaled;
    vy *= cap / scaled;
  }
  s[S.ballVX] = toUnits(vx);
  s[S.ballVY] = toUnits(vy);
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
      if (!figureInScope(rod, i)) continue;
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

/** Which figures may touch the ball. Omit it to use every figure. */
export interface StepScope {
  readonly rod: number;
  readonly figure?: number;
  /** False lets the ball pass every figure, so a preview can show wall bounces. */
  readonly figures?: boolean;
}

/** Advances the state by one tick, in place. */
export function step(s: SimState, input: TickInput, scope?: StepScope): void {
  scopeRod = scope ? scope.rod : -1;
  scopeFigure = scope?.figure ?? -1;
  scopeFigures = scope?.figures !== false;
  s[S.tick]++;
  moveRods(s, input);
  moveBall(s);
  updateGoal(s);
  scopeRod = -1;
  scopeFigure = -1;
  scopeFigures = true;
}

/** Smallest gap between the ball and any figure, in mm. For tests and diagnostics. */
export function figureGap(s: SimState, scope?: StepScope): number {
  let gap = Infinity;
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    if (scope && rod !== scope.rod) continue;
    const { x, count, spacing } = RODS[rod];
    const angle = s[rodBase(rod) + R.angle] * RAD_PER_UNIT;
    for (let i = 0; i < count; i++) {
      if (scope?.figure !== undefined && i !== scope.figure) continue;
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
