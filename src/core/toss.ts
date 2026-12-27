import {
  BALL_R,
  BOUNCE_LOSS,
  FOOT_HALF_WIDTH,
  GRAVITY,
  MAX_SCORE,
  PITCH_BOUNCE,
  POS_ONE,
  RODS,
  ROLL_FRICTION,
} from './constants.ts';
import { round, sqrt } from './math.ts';
import { R, rodBase, S, type SimState, toMm, toUnits } from './state.ts';

/**
 * How likely the ball is to stop at each distance from the halfway line, towards either goal:
 * distance in mm and height of the curve, with straight lines in between. Per team this gives
 * about 24% for row 3 (at 75 mm), 17% for row 4 (225), 7% for row 2 (375) and 2% for row 1 (525).
 */
export const TOSS_CURVE: readonly (readonly [distance: number, height: number])[] = [
  [10, 0],
  [45, 1],
  [110, 1],
  [225, 0.6],
  [375, 0.25],
  [525, 0.05],
  [580, 0],
];

/** Height of the ball's centre when it is let go: just clear of a figure standing on its head. */
const TOSS_HEIGHT = 175;
/** The ball lands on the halfway line, at most this far from the centre spot. */
const LANDING_SPREAD = 30;
/** No foot reaches halfway between two rows, so no ball is thrown to stop this close to it. */
const UNREACHABLE = 12;
const ROW_GAP = 150;
/** Farthest from the centre line that a ball stops. Near the goals the raised corners begin. */
const STOP_WIDTH = 220;
const STOP_WIDTH_AT_GOAL = 95;
const NEAR_GOAL = 430;
/** Room the ball needs beside the middle of a figure to roll past it. */
const PASS = BALL_R + FOOT_HALF_WIDTH + 6;
const PATHS_TRIED = 100;

const FALL_SPEED = sqrt(2 * GRAVITY * (TOSS_HEIGHT - BALL_R));
const FALL_TICKS = FALL_SPEED / GRAVITY;
/** Time from landing until the ball has stopped bouncing. */
const BOUNCE_TICKS = (() => {
  let ticks = 0;
  for (let v = FALL_SPEED; v > BOUNCE_LOSS; ) {
    v = PITCH_BOUNCE * (v - BOUNCE_LOSS);
    ticks += (2 * v) / GRAVITY;
  }
  return ticks;
})();

/** Speed at which a ball stops this far from its landing: it bounces evenly, then rolls out. */
function speedFor(distance: number): number {
  const lost = ROLL_FRICTION * BOUNCE_TICKS;
  return sqrt(lost * lost + 2 * ROLL_FRICTION * distance) - lost;
}

/** Evenly spread numbers from 0 to 1, always the same ones for the same seed. */
function numbersFrom(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Height of the curve at this distance from the halfway line. */
function curveAt(distance: number): number {
  const toHalfway = distance - Math.floor(distance / ROW_GAP + 0.5) * ROW_GAP;
  if (Math.abs(toHalfway) < UNREACHABLE) return 0;
  for (let i = 1; i < TOSS_CURVE.length; i++) {
    const [x0, h0] = TOSS_CURVE[i - 1];
    const [x1, h1] = TOSS_CURVE[i];
    if (distance >= x0 && distance <= x1) return h0 + ((h1 - h0) * (distance - x0)) / (x1 - x0);
  }
  return 0;
}

/** Draws a distance as often as the curve is high there. The curve is never higher than 1. */
function pickDistance(next: () => number): number {
  const end = TOSS_CURVE[TOSS_CURVE.length - 1][0];
  for (;;) {
    const distance = next() * end;
    if (next() < curveAt(distance)) return distance;
  }
}

/** Room between a ball that crosses a row at y and the middle of the nearest figure. */
function roomAt(s: SimState, rod: number, y: number): number {
  const { count, spacing } = RODS[rod];
  const rowY = toMm(s[rodBase(rod) + R.y]);
  let room = Infinity;
  for (let i = 0; i < count; i++) {
    room = Math.min(room, Math.abs(y - rowY - (i - (count - 1) / 2) * spacing));
  }
  return room;
}

/**
 * Throws the ball into the middle, from where it rolls towards one of the goals. How fast it
 * starts decides where it stops, and that follows TOSS_CURVE. It leaves in a direction that is
 * free of figures up to the row it stops at, if there is one, but players may still get in its
 * way. This is the only chance in the game. All of it comes from the seed, which the caller
 * draws, so the same seed and state always give the same toss. From here on the ball obeys
 * physics alone. Rows and score stay, except that a finished match starts over.
 * Returns where the ball stops if nothing touches it.
 */
export function tossBall(s: SimState, seed: number): number {
  const next = numbersFrom(seed);
  const side = next() < 0.5 ? -1 : 1;
  const distance = pickDistance(next);

  const spread = (size: number) => (2 * next() - 1) * size;
  const width = distance > NEAR_GOAL ? STOP_WIDTH_AT_GOAL : Math.min(STOP_WIDTH, distance);
  let landY = 0;
  let slope = 0;
  let best = -Infinity;
  for (let i = 0; i < PATHS_TRIED && best < PASS; i++) {
    const y = spread(LANDING_SPREAD);
    const rise = (spread(width) - y) / distance;
    let room = Infinity;
    for (let rod = 0; rod < RODS.length; rod++) {
      const rowX = RODS[rod].x * side;
      // The row it stops at is meant to get the ball, so only those before it are passed.
      if (rowX < 0 || rowX > distance - ROW_GAP / 2) continue;
      room = Math.min(room, roomAt(s, rod, y + rise * rowX) / sqrt(1 + rise * rise));
    }
    if (room > best) {
      best = room;
      landY = y;
      slope = rise;
    }
  }

  const perX = sqrt(1 + slope * slope);
  const forward = speedFor(distance * perX) / perX;
  const vx = side * forward;
  const vy = forward * slope;

  s[S.ballX] = toUnits(-vx * FALL_TICKS);
  s[S.ballY] = toUnits(landY - vy * FALL_TICKS);
  s[S.ballZ] = toUnits(TOSS_HEIGHT);
  s[S.ballVX] = toUnits(vx);
  s[S.ballVY] = toUnits(vy);
  s[S.ballVZ] = 0;
  // It already turns as a rolling ball does, so the pitch does not brake it when it lands.
  s[S.ballWX] = round((-vy / BALL_R) * POS_ONE);
  s[S.ballWY] = round((vx / BALL_R) * POS_ONE);
  s[S.ballWZ] = 0;
  s[S.stranded] = 0;
  s[S.goalTimer] = 0;
  if (s[S.score_team_1] >= MAX_SCORE || s[S.score_team_2] >= MAX_SCORE) {
    s[S.score_team_1] = 0;
    s[S.score_team_2] = 0;
  }
  return side * distance;
}
