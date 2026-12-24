import {
  BALL_R,
  FIELD_HALF_X,
  GOAL_PAUSE_TICKS,
  RAD_PER_UNIT,
  RODS,
  ROD_COUNT,
  ROD_LEVEL_SPIN,
  ROD_MAX_ANGLE,
  ROD_MAX_SPIN,
  TURN,
  SHOT_MERGE_TICKS,
  SHOT_MIN_SPEED,
  SLIDE_INPUT_ONE,
  SLIDE_MAX,
  SPIN_INPUT_SHIFT,
} from './constants.ts';
import { createContact, figureContact } from './collision.ts';
import { I, type TickInput } from './input.ts';
import { clamp, cos, round, sin, sqrt } from './math.ts';
import { stepRapier, type RodPose } from './rapier.ts';
import { R, rodBase, S, type SimState, toMm, toUnits } from './state.ts';

const contact = createContact();
const fromPose: RodPose[] = Array.from({ length: ROD_COUNT }, () => ({ y: 0, angle: 0 }));
const toPose: RodPose[] = Array.from({ length: ROD_COUNT }, () => ({ y: 0, angle: 0 }));

function moveRods(s: SimState, input: TickInput): void {
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const b = rodBase(rod);
    const c = rod * I.size;

    const angle = s[b + R.angle];
    let target = s[b + R.target];
    let follow = 1;
    if (input[c + I.hold] !== 0) {
      target += input[c + I.spin] * SPIN_INPUT_SHIFT;
    } else if (Math.abs(target - angle) <= ROD_LEVEL_SPIN) {
      const nearest = round(angle / TURN) * TURN;
      target = angle - clamp(angle - nearest, -ROD_LEVEL_SPIN, ROD_LEVEL_SPIN);
    }
    let spin = clamp(round((target - angle) * follow), -ROD_MAX_SPIN, ROD_MAX_SPIN);
    if (spin === 0) spin = target - angle;
    let next = angle + spin;
    if (next > ROD_MAX_ANGLE || next < -ROD_MAX_ANGLE) {
      const shift = next > 0 ? -TURN : TURN;
      next += shift;
      target += shift;
    }
    s[b + R.target] = target;
    fromPose[rod].angle = angle * RAD_PER_UNIT;
    toPose[rod].angle = next * RAD_PER_UNIT;
    s[b + R.angle] = next;
    s[b + R.spin] = spin;

    const wanted =
      (clamp(input[c + I.slide], -SLIDE_INPUT_ONE, SLIDE_INPUT_ONE) / SLIDE_INPUT_ONE) * SLIDE_MAX;
    const y = toMm(s[b + R.y]);
    const { travel } = RODS[rod];
    const nextY = clamp(y + wanted, -travel, travel);
    const vy = nextY - y;
    fromPose[rod].y = y;
    toPose[rod].y = nextY;
    s[b + R.y] = toUnits(nextY);
    s[b + R.vy] = nextY === travel || nextY === -travel ? 0 : toUnits(vy);
  }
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

function nearestSpinningRod(s: SimState): number {
  const x = toMm(s[S.ballX]);
  let best = -1;
  let bestDist = Infinity;
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    if (s[rodBase(rod) + R.spin] === 0) continue;
    const dist = Math.abs(x - RODS[rod].x);
    if (dist < bestDist) {
      bestDist = dist;
      best = rod;
    }
  }
  return best;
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
  if (s[S.goalTimer] > 0) {
    moveRods(s, input);
    updateGoal(s);
    return;
  }

  const vx0 = toMm(s[S.ballVX]);
  const vy0 = toMm(s[S.ballVY]);
  const beforeSpeed = sqrt(vx0 * vx0 + vy0 * vy0);
  moveRods(s, input);
  const next = stepRapier(
    toMm(s[S.ballX]),
    toMm(s[S.ballY]),
    toMm(s[S.ballVX]),
    toMm(s[S.ballVY]),
    fromPose,
    toPose,
  );
  s[S.ballX] = toUnits(next.x);
  s[S.ballY] = toUnits(next.y);
  s[S.ballVX] = toUnits(next.vx);
  s[S.ballVY] = toUnits(next.vy);

  const speed = sqrt(next.vx * next.vx + next.vy * next.vy);
  if (speed > beforeSpeed + 0.05) {
    const rod = nearestSpinningRod(s);
    if (rod >= 0) recordShot(s, rod, speed, s[rodBase(rod) + R.spin] * RAD_PER_UNIT);
  }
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
