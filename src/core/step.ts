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
  FOOT_BOUNCE_FULL,
  FOOT_BOUNCE_START,
  FOOT_FRICTION,
  FOOT_PRESS_LOAD,
  FOOT_REST_LOAD,
  FOOT_STATIC_FRICTION,
  FOOT_SOFT_MOUSE_MM,
  FOOT_SOFT_SPEED,
  BALL_INERTIA,
  BALL_MASS,
  FOOT_HALF_THICKNESS,
  POS_ONE,
  GOAL_BACK_BOUNCE,
  GOAL_DRAG,
  GOAL_PAUSE_TICKS,
  MAX_SCORE,
  LEG_LENGTH,
  PIN_NORMAL,
  RAD_PER_UNIT,
  RODS,
  ROD_COUNT,
  ROD_INERTIA,
  ROD_MASS,
  ROD_MAX_ANGLE,
  ROD_MAX_SPIN,
  ROLL_DRAG,
  ROLL_FRICTION,
  TABLE_YAW_FRICTION,
  TURN,
  SHOT_MERGE_TICKS,
  SHOT_MIN_SPEED,
  SLIDE_INPUT_ONE,
  SLIDE_MAX,
  SPIN_INPUT_SHIFT,
  TICK_RATE,
  WALL_BOUNCE,
  WALL_SPEED_KEEP,
} from './constants.ts';
import { getTune } from './tune.ts';
import { createContact, figureContact, FIRST_GOAL_BACK, WALL_COUNT, wallContact } from './collision.ts';
import { I, type TickInput } from './input.ts';
import { clamp, cos, round, sin, sqrt } from './math.ts';
import { R, rodBase, S, type SimState, toMm, toUnits } from './state.ts';

/** Gaps below this count as touching, in mm. */
const TOUCH = 0.02;
/** Contact normal this far downward means the sole is pressing the ball into the table. */
const PINCH_NZ = -0.9;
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
const commandY = new Float64Array(ROD_COUNT);
const commandA = new Float64Array(ROD_COUNT);
const heldRod = new Uint8Array(ROD_COUNT);
/** Soft contacts already given their impulse this tick, so later passes do not stack it. */
const softHit = new Uint8Array(ROD_COUNT * 8);
/** When set, only this rod, and optionally one figure, can touch the ball. */
let scopeRod = -1;
let scopeFigure = -1;
let scopeFigures = true;
let scopeOnly: readonly { rod: number; figure: number }[] | null = null;

function figureInScope(rod: number, i: number): boolean {
  if (!scopeFigures) return false;
  if (scopeOnly) return scopeOnly.some((item) => item.rod === rod && item.figure === i);
  if (scopeRod < 0) return true;
  return rod === scopeRod && (scopeFigure < 0 || i === scopeFigure);
}

function resist(held: boolean, slide: boolean): number {
  const tune = getTune();
  if (held) return slide ? tune.heldSlideResist : tune.heldSpinResist;
  return slide ? tune.freeSlideResist : tune.freeSpinResist;
}

function damping(held: boolean): number {
  const tune = getTune();
  return held ? tune.heldDamping : tune.freeDamping;
}

function moveRods(s: SimState, input: TickInput): void {
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const b = rodBase(rod);
    const c = rod * I.size;
    const held = input[c + I.hold] !== 0;
    const wasHeld = s[b + R.held] !== 0;
    heldRod[rod] = held ? 1 : 0;

    const angle = s[b + R.angle];
    let target = s[b + R.target];
    let spin = s[b + R.spin];
    if (held) {
      target += input[c + I.spin] * SPIN_INPUT_SHIFT;
      let command = clamp(target - angle, -ROD_MAX_SPIN, ROD_MAX_SPIN);
      if (command === 0) command = target - angle;
      commandA[rod] = command * RAD_PER_UNIT;
      // A grab keeps part of the free spin, then the hand sets the turn.
      spin = wasHeld ? command : round(spin * (1 - getTune().heldSpinResist) + command);
    } else {
      commandA[rod] = 0;
      // A free rod keeps the spin the hit gave it. Damping is the only brake.
      spin = round(spin * (1 - getTune().freeDamping));
      target = angle + spin;
    }
    spin = clamp(spin, -ROD_MAX_SPIN, ROD_MAX_SPIN);
    let next = angle + spin;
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

    const y = toMm(s[b + R.y]);
    const { travel } = RODS[rod];
    let vy = toMm(s[b + R.vy]);
    const slide = clamp(input[c + I.slide], -SLIDE_INPUT_ONE, SLIDE_INPUT_ONE);
    if (held || slide !== 0) {
      const wanted = (slide / SLIDE_INPUT_ONE) * SLIDE_MAX;
      commandY[rod] = wanted;
      vy = held && !wasHeld ? vy * (1 - getTune().heldSlideResist) + wanted : wanted;
    } else {
      commandY[rod] = 0;
      vy *= 1 - getTune().freeDamping;
    }
    const nextY = clamp(y + vy, -travel, travel);
    vy = nextY - y;
    poseY[rod] = y;
    moveY[rod] = vy;
    s[b + R.y] = toUnits(nextY);
    s[b + R.vy] = nextY === travel || nextY === -travel ? 0 : toUnits(vy);
    s[b + R.held] = held ? 1 : 0;
  }
}

/** Writes the pose and velocity the collision left on each rod. */
function storeRods(s: SimState): void {
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const b = rodBase(rod);
    const { travel } = RODS[rod];
    const y = clamp(poseY[rod] + moveY[rod], -travel, travel);
    s[b + R.y] = toUnits(y);
    s[b + R.vy] = y === travel || y === -travel ? 0 : toUnits(moveY[rod]);
    let angle = round((poseA[rod] + moveA[rod]) / RAD_PER_UNIT);
    if (angle > ROD_MAX_ANGLE || angle < -ROD_MAX_ANGLE) angle += angle > 0 ? -TURN : TURN;
    s[b + R.angle] = angle;
    s[b + R.spin] = round(moveA[rod] / RAD_PER_UNIT);
  }
}

/** Shares a contact impulse with the whole rod, then applies hold resistance. */
function pushRod(rod: number, j: number, ny: number, lever: number, t: number): void {
  const held = heldRod[rod] !== 0;
  const nowY = poseY[rod] + moveY[rod] * t;
  const nowA = poseA[rod] + moveA[rod] * t;
  const beforeY = moveY[rod];
  const beforeA = moveA[rod];
  moveY[rod] -= (j * ny) / ROD_MASS;
  moveA[rod] -= (j * lever) / ROD_INERTIA;
  const slideKeep = 1 - resist(held, true);
  const spinKeep = 1 - resist(held, false);
  const damp = 1 - damping(held) * 0.35;
  if (held) {
    moveY[rod] = commandY[rod] + (moveY[rod] - commandY[rod]) * slideKeep * damp;
    moveA[rod] = commandA[rod] + (moveA[rod] - commandA[rod]) * spinKeep * damp;
  } else {
    // Resist only the change from this hit, so a free row keeps the motion it already had.
    moveY[rod] = beforeY + (moveY[rod] - beforeY) * slideKeep * damp;
    moveA[rod] = beforeA + (moveA[rod] - beforeA) * spinKeep * damp;
  }
  const left = 1 - t;
  const { travel } = RODS[rod];
  let endY = nowY + moveY[rod] * left;
  if (endY > travel || endY < -travel) {
    endY = endY > travel ? travel : -travel;
    moveY[rod] = left > 1e-6 ? (endY - nowY) / left : 0;
  }
  // Keep pose + move * t equal to the pose at the contact.
  poseY[rod] = nowY - moveY[rod] * t;
  poseA[rod] = nowA - moveA[rod] * t;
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
const ball = { x: 0, y: 0, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0 };

const fromSpin = (units: number) => units / POS_ONE;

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

/** Soft-contact and bounce speeds follow the mouse-to-ball setting. */
function mouseScale(): number {
  return getTune().mouseMm / FOOT_SOFT_MOUSE_MM;
}

/** Bounce grows with closing speed, and stays off for a gentle touch. */
function footBounce(closing: number): number {
  const scale = mouseScale();
  const start = FOOT_BOUNCE_START * scale;
  const full = FOOT_BOUNCE_FULL * scale;
  if (closing <= start) return 0;
  if (closing >= full) return FOOT_BOUNCE;
  return (FOOT_BOUNCE * (closing - start)) / (full - start);
}

/**
 * Normal impulse for one contact. Below the soft limit the push grows with the
 * square of closing speed, so a micro touch stays small. Above it the contact
 * matches the foot, then bounce comes in.
 */
function footPush(closing: number): number {
  const soft = FOOT_SOFT_SPEED * mouseScale();
  if (closing <= soft) return (closing * closing) / soft;
  return (1 + footBounce(closing)) * closing;
}

/**
 * Resolves one figure contact.
 * The normal impulse follows the closing speed. Friction is limited by that
 * impulse, so a graze is not treated as a kick and a push can roll the ball.
 */
/** Velocity of the ball's contact point, including its spin. */
function ballContactVelocity(nx: number, ny: number, nz: number): [number, number, number] {
  const rx = -BALL_R * nx;
  const ry = -BALL_R * ny;
  const rz = -BALL_R * nz;
  return [
    ball.vx + ball.wy * rz - ball.wz * ry,
    ball.vy + ball.wz * rx - ball.wx * rz,
    ball.wx * ry - ball.wy * rx,
  ];
}

function resolveFigure(s: SimState, rod: number, i: number, t: number): void {
  touchFigure(rod, i, t);
  if (contact.gap >= TOUCH) return;
  const ratio = getTune().mouseBall;
  const { nx, ny, nz } = contact;
  // Contact-point velocity stays in real millimetres, including the turn of the rod.
  const cvx = contact.spinX * moveA[rod] * ratio;
  const cvy = moveY[rod] * ratio;
  const cvz = contact.spinZ * moveA[rod] * ratio;
  let [bvx, bvy, bvz] = ballContactVelocity(nx, ny, nz);
  let rvx = bvx - cvx;
  let rvy = bvy - cvy;
  let rvz = bvz - cvz;
  const approach = rvx * nx + rvy * ny + rvz * nz;
  let normalImpulse = 0;
  const held = heldRod[rod] !== 0;
  const slideYield = 1 - resist(held, true);
  const spinYield = 1 - resist(held, false);
  if (approach < 0) {
    const closing = -approach;
    const soft = FOOT_SOFT_SPEED * mouseScale();
    const id = rod * 8 + i;
    if (closing > soft || !softHit[id]) {
      if (closing <= soft) softHit[id] = 1;
      const lever = contact.spinX * nx + contact.spinZ * nz;
      // Resistance decides how much of the rod can yield. The ball only feels that yield.
      const invRod = (slideYield * ny * ny) / ROD_MASS + (spinYield * lever * lever) / ROD_INERTIA;
      const push = footPush(closing);
      normalImpulse = push / (1 / BALL_MASS + invRod);
      ball.vx += (normalImpulse / BALL_MASS) * nx;
      ball.vy += (normalImpulse / BALL_MASS) * ny;
      pushRod(rod, normalImpulse, ny, lever, t);
      recordShot(s, rod, sqrt(ball.vx * ball.vx + ball.vy * ball.vy), moveA[rod]);
    }
  }
  // A touching contact keeps a normal load from the overlap, so friction can act
  // even when the surfaces are not closing. A graze stays light; a pressed face
  // can hold the ball. The sole on top of the ball keeps its stronger pinch load.
  if (contact.gap < TOUCH) {
    const press = Math.max(0, -contact.gap);
    // An upright face or side can hold a resting ball. A leaning sole keeps its own pinch load.
    const upright = Math.abs(contact.nz) < 0.35;
    let rest = upright ? FOOT_REST_LOAD + press * FOOT_PRESS_LOAD : 0;
    if (held && contact.nz <= PINCH_NZ && moveA[rod] === 0) {
      rest = Math.max(rest, 0.9 + Math.max(0, TOUCH - contact.gap) * 1.4);
    }
    if (normalImpulse < rest) normalImpulse = rest;
  }
  // Friction uses the normal impulse and the slip at the contact point, including ball spin.
  // The table patch resists yaw between passes, so a sliding face can keep driving the ball.
  const applyFootFriction = () => {
    [bvx, bvy, bvz] = ballContactVelocity(nx, ny, nz);
    rvx = bvx - cvx;
    rvy = bvy - cvy;
    rvz = bvz - cvz;
    const normal = rvx * nx + rvy * ny + rvz * nz;
    if (normalImpulse <= 0) return;
    const tx = rvx - normal * nx;
    const ty = rvy - normal * ny;
    const tz = rvz - normal * nz;
    const slip = sqrt(tx * tx + ty * ty + tz * tz);
    if (slip <= 1e-8) return;
    const ux = tx / slip;
    const uy = ty / slip;
    const uz = tz / slip;
    const leverT = contact.spinX * ux + contact.spinZ * uz;
    const invBall = 1 / BALL_MASS + (BALL_R * BALL_R) / BALL_INERTIA;
    const invRod = (slideYield * uy * uy) / ROD_MASS + (spinYield * leverT * leverT) / ROD_INERTIA;
    const needed = slip / (invBall + invRod);
    const stick = (contact.nz <= PINCH_NZ ? 1 : FOOT_STATIC_FRICTION) * normalImpulse;
    const slide = (contact.nz <= PINCH_NZ ? 1 : FOOT_FRICTION) * normalImpulse;
    const grip = needed <= stick ? needed : Math.min(needed, slide);
    ball.vx -= (grip / BALL_MASS) * ux;
    ball.vy -= (grip / BALL_MASS) * uy;
    const rx = -BALL_R * nx;
    const ry = -BALL_R * ny;
    const rz = -BALL_R * nz;
    const jx = -grip * ux;
    const jy = -grip * uy;
    const jz = -grip * uz;
    ball.wx += (ry * jz - rz * jy) / BALL_INERTIA;
    ball.wy += (rz * jx - rx * jz) / BALL_INERTIA;
    ball.wz += (rx * jy - ry * jx) / BALL_INERTIA;
    pushRod(rod, -grip, uy, leverT, t);
  };
  const yawPasses = Math.abs(contact.nz) < 0.35 && Math.abs(moveA[rod]) < 0.02 ? 4 : 1;
  for (let pass = 0; pass < yawPasses; pass++) {
    applyFootFriction();
    if (pass === yawPasses - 1 || normalImpulse <= 0 || ball.wz === 0) continue;
    const yaw = ball.wz > 0 ? TABLE_YAW_FRICTION : -TABLE_YAW_FRICTION;
    ball.wz = Math.abs(ball.wz) <= TABLE_YAW_FRICTION ? 0 : ball.wz - yaw;
  }
  // The table holds the ball up. While the sole presses down, table friction
  // lets the ball roll instead of only spinning in place.
  if (held && contact.nz <= PINCH_NZ && normalImpulse > 0 && moveA[rod] === 0) {
    const [tvx, tvy] = ballContactVelocity(0, 0, 1);
    const slip = sqrt(tvx * tvx + tvy * tvy);
    if (slip > 1e-8) {
      const ux = tvx / slip;
      const uy = tvy / slip;
      const invBall = 1 / BALL_MASS + (BALL_R * BALL_R) / BALL_INERTIA;
      const grip = Math.min(slip / invBall, normalImpulse);
      ball.vx -= (grip / BALL_MASS) * ux;
      ball.vy -= (grip / BALL_MASS) * uy;
      const rz = -BALL_R;
      ball.wx += (-rz * -grip * uy) / BALL_INERTIA;
      ball.wy += (rz * -grip * ux) / BALL_INERTIA;
    }
  }
  if (contact.gap < 0) {
    const flat = sqrt(nx * nx + ny * ny);
    // A sole seated on the ball cannot be cleared by shoving the ball sideways.
    if (!(contact.nz <= PINCH_NZ && flat < 0.55)) {
      const h = flat < PIN_NORMAL ? PIN_NORMAL : flat;
      const ux = flat > 0 ? nx / flat : 1;
      const uy = flat > 0 ? ny / flat : 0;
      // Once a slow lean is climbing onto the ball, stop shoving it to the toe
      // so the sole can come down on the ball.
      const climbing =
        heldRod[rod] !== 0 &&
        contact.nz < -0.35 &&
        Math.abs(moveA[rod]) < 0.01 &&
        moveA[rod] * (ball.x - RODS[rod].x) > 0;
      if (!climbing) {
        ball.x -= (contact.gap / h) * ux;
        ball.y -= (contact.gap / h) * uy;
      }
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
        if (contact.nz <= PINCH_NZ && flat < 0.55) continue;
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

function moveBall(s: SimState): void {
  ball.x = toMm(s[S.ballX]);
  ball.y = toMm(s[S.ballY]);
  ball.vx = toMm(s[S.ballVX]);
  ball.vy = toMm(s[S.ballVY]);
  ball.wx = fromSpin(s[S.ballWX]);
  ball.wy = fromSpin(s[S.ballWY]);
  ball.wz = fromSpin(s[S.ballWZ]);
  softHit.fill(0);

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
        if (figureInScope(rod, i)) resolveFigure(s, rod, i, t);
      }
    }
    for (let wall = 0; wall < WALL_COUNT; wall++) resolveWall(wall);

    blockPinchedRods(s, t);
    if (jams < MAX_JAMS && blockJammedRods(s, t, prevT)) {
      jams++;
      t = prevT;
      ball.x = prevX;
      ball.y = prevY;
      ball.vx = 0;
      ball.vy = 0;
      ball.wx = 0;
      ball.wy = 0;
      ball.wz = 0;
      continue;
    }

    const speed = sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    const maxSpeed = Math.min(BALL_MAX_SPEED, (getTune().maxSpeed * 1000) / TICK_RATE);
    if (speed > maxSpeed) {
      const keep = maxSpeed / speed;
      ball.vx *= keep;
      ball.vy *= keep;
      ball.wx *= keep;
      ball.wy *= keep;
      ball.wz *= keep;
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
  const placedX = ball.x;
  const placedY = ball.y;
  keepOnTable();
  if (ball.x !== placedX || ball.y !== placedY) separateOverlap();

  const speed = sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
  if (speed > 0) {
    const drag = inGoal ? GOAL_DRAG : ROLL_DRAG;
    const slower = Math.max(0, speed - ROLL_FRICTION - drag * speed) / speed;
    ball.vx *= slower;
    ball.vy *= slower;
    ball.wx *= slower;
    ball.wy *= slower;
    ball.wz *= slower;
  }

  storeRods(s);
  s[S.ballX] = toUnits(ball.x);
  s[S.ballY] = toUnits(ball.y);
  let vx = ball.vx;
  let vy = ball.vy;
  const scaled = sqrt(vx * vx + vy * vy);
  const cap = Math.min(BALL_MAX_SPEED, (getTune().maxSpeed * 1000) / TICK_RATE);
  if (scaled > cap) {
    const keep = cap / scaled;
    vx *= keep;
    vy *= keep;
    ball.wx *= keep;
    ball.wy *= keep;
    ball.wz *= keep;
  }
  s[S.ballVX] = toUnits(vx);
  s[S.ballVY] = toUnits(vy);
  s[S.ballWX] = round(ball.wx * POS_ONE);
  s[S.ballWY] = round(ball.wy * POS_ONE);
  s[S.ballWZ] = round(ball.wz * POS_ONE);
}

/**
 * A ball squeezed between a moving foot and something solid stops that foot, the
 * way it stops a real rod. Returns whether a rod was stopped.
 */
/** A sole pressed into the ball stops turning further, without freezing the ball. */
function blockPinchedRods(s: SimState, t: number): boolean {
  let blocked = false;
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    if (!canReach(rod, 0) || moveA[rod] === 0) continue;
    for (let i = 0; i < RODS[rod].count; i++) {
      if (!figureInScope(rod, i)) continue;
      touchFigure(rod, i, t);
      // A slow lean seats the sole on the ball. Further rotation would lift off,
      // so the rod stops there until the player turns back or drives through.
      const seated =
        heldRod[rod] !== 0 &&
        Math.abs(moveA[rod]) < 0.003 &&
        contact.nz <= -0.9 &&
        contact.gap < 0.3 &&
        contact.gap > -1.2;
      if (!seated && (contact.gap > -0.05 || contact.nz > -0.9)) continue;
      const spinN = (contact.spinX * contact.nx + contact.spinZ * contact.nz) * moveA[rod];
      if (seated ? spinN < 0 : spinN > 0) {
        blockSpin(s, rod, t);
        blocked = true;
      }
    }
  }
  return blocked;
}

function blockJammedRods(s: SimState, t: number, prevT: number): boolean {
  let blocked = false;
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    if (!canReach(rod, 0)) continue;
    for (let i = 0; i < RODS[rod].count; i++) {
      if (!figureInScope(rod, i)) continue;
      if (moveA[rod] === 0 && moveY[rod] === 0) break;
      touchFigure(rod, i, t);
      if (contact.gap > -JAM) continue;
      if (
        heldRod[rod] !== 0 &&
        contact.nz < -0.35 &&
        Math.abs(moveA[rod]) < 0.01 &&
        moveA[rod] * (ball.x - RODS[rod].x) > 0
      )
        continue;
      const spinN = (contact.spinX * contact.nx + contact.spinZ * contact.nz) * moveA[rod];
      const slideN = moveY[rod] * contact.ny;
      // A downward corner contact has almost no sideways normal, so the slide is
      // not what is crushing the ball. A wall jam still has a sideways normal.
      const slideJam = slideN > 0 && Math.abs(contact.ny) >= PIN_NORMAL;
      if (spinN > 0) blockSpin(s, rod, prevT);
      if (slideJam) blockSlide(s, rod, prevT);
      if (spinN > 0 || slideJam) blocked = true;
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

/** Which figures may touch the ball. Omit it to use every figure. */
export interface StepScope {
  readonly rod?: number;
  readonly figure?: number;
  /** False lets the ball pass every figure. */
  readonly figures?: boolean;
  /** When set, only these figures can touch the ball. */
  readonly only?: readonly { rod: number; figure: number }[];
}

/** Advances the state by one tick, in place. */
export function step(s: SimState, input: TickInput, scope?: StepScope): void {
  scopeRod = scope?.rod ?? -1;
  scopeFigure = scope?.figure ?? -1;
  scopeFigures = scope?.figures !== false;
  scopeOnly = scope?.only ?? null;
  s[S.tick]++;
  moveRods(s, input);
  moveBall(s);
  const returning = s[S.goalTimer] === 1;
  updateGoal(s);
  // The spot can sit inside a figure. Push the ball out on the tick it returns.
  if (returning && s[S.goalTimer] === 0) {
    ball.x = toMm(s[S.ballX]);
    ball.y = toMm(s[S.ballY]);
    separateOverlap();
    s[S.ballX] = toUnits(ball.x);
    s[S.ballY] = toUnits(ball.y);
  }
  scopeRod = -1;
  scopeFigure = -1;
  scopeFigures = true;
  scopeOnly = null;
}

/** Smallest gap between the ball and any figure, in mm. For tests and diagnostics. */
export function figureGap(s: SimState, scope?: StepScope): number {
  let gap = Infinity;
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    if (scope?.only && !scope.only.some((item) => item.rod === rod)) continue;
    if (scope && !scope.only && scope.rod !== undefined && rod !== scope.rod) continue;
    const { x, count, spacing } = RODS[rod];
    const angle = s[rodBase(rod) + R.angle] * RAD_PER_UNIT;
    for (let i = 0; i < count; i++) {
      if (scope?.only && !scope.only.some((item) => item.rod === rod && item.figure === i)) continue;
      if (!scope?.only && scope?.figure !== undefined && i !== scope.figure) continue;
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
