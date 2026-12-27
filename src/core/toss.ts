import {
  BALL_R,
  BOUNCE_LOSS,
  GRAVITY,
  MAX_SCORE,
  PITCH_BOUNCE,
  POS_ONE,
  RODS,
  ROLL_FRICTION,
  TEAM_RODS,
  type Team,
} from './constants.ts';
import { round, sqrt } from './math.ts';
import { R, rodBase, S, type SimState, toMm, toUnits } from './state.ts';

/** Chance that the ball goes to the midfield (row 3) of a team. The attack (row 4) gets the rest. */
export const TOSS_TO_ROW_3 = 0.45;
export const TOSS_TO_ROW_4 = 0.05;

/** Height of the ball's centre when it is let go: just clear of a figure standing on its head. */
const TOSS_HEIGHT = 175;
/** The ball lands on the halfway line, at most this far from the centre spot. */
const LANDING_SPREAD = 30;
/** Where the ball stops if nobody touches it: this far from the row at most, along the table. */
const STOP_SPREAD = 20;
/** Farthest from the centre line that a ball for row 3 crosses that row. */
const CROSSING_SPREAD = 60;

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

export interface TossTarget {
  readonly team: Team;
  /** The row as players count them. */
  readonly row: 3 | 4;
}

function pickTarget(draw: number): TossTarget {
  if (draw < TOSS_TO_ROW_3) return { team: 0, row: 3 };
  if (draw < 2 * TOSS_TO_ROW_3) return { team: 1, row: 3 };
  return { team: draw < 2 * TOSS_TO_ROW_3 + TOSS_TO_ROW_4 ? 0 : 1, row: 4 };
}

/** The gap between two figures of a row that is nearest to the centre line. */
function nearestGap(s: SimState, rod: number): number {
  const { count, spacing } = RODS[rod];
  const rowY = toMm(s[rodBase(rod) + R.y]);
  let nearest = Infinity;
  for (let i = 0; i < count - 1; i++) {
    const y = rowY + (i + 1 - count / 2) * spacing;
    if (Math.abs(y) < Math.abs(nearest)) nearest = y;
  }
  return nearest;
}

/**
 * Throws the ball into the middle, from where it rolls to row 3 or 4 of one team. This is the
 * only chance in the game. All of it comes from the seed, which the caller draws, so the same
 * seed and state always give the same toss. From here on the ball obeys physics alone, and
 * players may stop it on its way. Rows and score stay, except that a finished match starts over.
 */
export function tossBall(s: SimState, seed: number): TossTarget {
  const next = numbersFrom(seed);
  const target = pickTarget(next());
  const rowX = RODS[TEAM_RODS[target.team][target.row - 1]].x;
  const side = rowX < 0 ? -1 : 1;
  const midfieldOnTheWay = RODS.findIndex(({ x, count }) => count === 5 && x * side > 0);

  const spread = (size: number) => (2 * next() - 1) * size;
  const stopX = rowX + spread(STOP_SPREAD);
  // Where the path meets the first row. A ball for row 4 goes between two figures there.
  const crossY = target.row === 3 ? spread(CROSSING_SPREAD) : nearestGap(s, midfieldOnTheWay);
  const landY = target.row === 3 ? spread(LANDING_SPREAD) : crossY / 2;

  const slope = (crossY - landY) / RODS[midfieldOnTheWay].x;
  const perX = sqrt(1 + slope * slope);
  const speed = speedFor(Math.abs(stopX) * perX);
  const vx = (side * speed) / perX;
  const vy = vx * slope;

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
  return target;
}
