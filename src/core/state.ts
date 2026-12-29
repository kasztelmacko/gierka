import {
  BALL_R,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  MAX_SCORE,
  POS_ONE,
  RODS,
  ROD_COUNT,
} from './constants.ts';
import { clamp, round } from './math.ts';

/**
 * The whole simulation state is one Int32Array: cheap to copy, hash, compare and
 * send, which is what snapshots and rollback need in online play.
 */
export type SimState = Int32Array;

export const S = {
  tick: 0,
  /** Ticks left until the ball returns to its spot after a goal or after leaving play, else 0. */
  goalTimer: 1,
  score_team_1: 2,
  score_team_2: 3,
  ballX: 4,
  ballY: 5,
  ballVX: 6,
  ballVY: 7,
  /** Ball angular velocity, in units of POS_ONE per radian/tick. */
  ballWX: 8,
  ballWY: 9,
  ballWZ: 10,
  spotX: 11,
  spotY: 12,
  /** Height of the ball's centre above the pitch. */
  ballZ: 13,
  ballVZ: 14,
  /**
   * Ticks the ball has been lying still off the pitch. In the pause before it returns: 1 after a
   * goal, 0 after it left play.
   */
  stranded: 15,
  rods: 16,
} as const;

export const R = {
  y: 0,
  vy: 1,
  angle: 2,
  /** Where the hand has turned the rod to. A held rod follows as fast as its weight allows. */
  target: 3,
  spin: 4,
  held: 5,
  /** Where the hand has slid the rod to. */
  slideTarget: 6,
  /** Top speeds of the hand, at the ball, since the rod last caught up. The rod does not exceed them. */
  spinReach: 7,
  slideReach: 8,
  size: 9,
} as const;

const STATE_SIZE = S.rods + ROD_COUNT * R.size;

export const rodBase = (rod: number) => S.rods + rod * R.size;

export const toUnits = (mm: number) => round(mm * POS_ONE);
export const toMm = (units: number) => units / POS_ONE;

/** Sets the score back to 0 once a match is over. */
export function clearFinishedMatch(s: SimState): void {
  if (s[S.score_team_1] < MAX_SCORE && s[S.score_team_2] < MAX_SCORE) return;
  s[S.score_team_1] = 0;
  s[S.score_team_2] = 0;
}

/** Puts every row back in the middle, upright and at rest. */
export function resetRows(s: SimState): void {
  s.fill(0, S.rods);
}

/** A ball spot and the slide offset of each rod, in mm. */
export interface Layout {
  readonly ball: readonly [x: number, y: number];
  readonly rods?: Readonly<Record<number, number>>;
}

export function createState(layout: Layout): SimState {
  const s = new Int32Array(STATE_SIZE);
  const maxX = FIELD_HALF_X - BALL_R;
  const maxY = FIELD_HALF_Y - BALL_R;
  s[S.ballX] = s[S.spotX] = toUnits(clamp(layout.ball[0], -maxX, maxX));
  s[S.ballY] = s[S.spotY] = toUnits(clamp(layout.ball[1], -maxY, maxY));
  s[S.ballZ] = toUnits(BALL_R);
  for (const [rod, y] of Object.entries(layout.rods ?? {})) {
    const { travel } = RODS[Number(rod)];
    const b = rodBase(Number(rod));
    s[b + R.y] = s[b + R.slideTarget] = toUnits(clamp(y, -travel, travel));
  }
  return s;
}
