import {
  BALL_R,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  POS_ONE,
  RODS,
  ROD_COUNT,
  ROD_MAX_ANGLE,
} from './constants.ts';
import { clamp, round } from './math.ts';

/**
 * The whole simulation state is one Int32Array: cheap to copy, hash, compare and
 * send, which is what snapshots and rollback need in online play.
 */
export type SimState = Int32Array;

export const S = {
  tick: 0,
  /** Ticks left until the ball returns to its spot after a goal, else 0. */
  goalTimer: 1,
  scoreBlack: 2,
  scoreGreen: 3,
  ballX: 4,
  ballY: 5,
  ballVX: 6,
  ballVY: 7,
  spotX: 8,
  spotY: 9,
  /** Last shot: number of shots, tick, rod, top ball speed, rod spin at that contact. */
  shotCount: 10,
  shotTick: 11,
  shotRod: 12,
  shotSpeed: 13,
  shotSpin: 14,
  /** 1 while rods speed up and slow down when sliding, 0 while they slide at full speed at once. */
  slideAccel: 15,
  rods: 16,
} as const;

export const R = { y: 0, vy: 1, angle: 2, target: 3, spin: 4, size: 5 } as const;

export const STATE_SIZE = S.rods + ROD_COUNT * R.size;

export const rodBase = (rod: number) => S.rods + rod * R.size;

export const toUnits = (mm: number) => round(mm * POS_ONE);
export const toMm = (units: number) => units / POS_ONE;

/** A ball spot and the slide offset of each rod, in mm. */
export interface Layout {
  readonly ball: readonly [x: number, y: number];
  readonly rods?: Readonly<Record<number, number>>;
  readonly slideAccel?: boolean;
}

export function createState(layout: Layout): SimState {
  const s = new Int32Array(STATE_SIZE);
  const maxX = FIELD_HALF_X - BALL_R;
  const maxY = FIELD_HALF_Y - BALL_R;
  s[S.ballX] = s[S.spotX] = toUnits(clamp(layout.ball[0], -maxX, maxX));
  s[S.ballY] = s[S.spotY] = toUnits(clamp(layout.ball[1], -maxY, maxY));
  s[S.shotRod] = -1;
  s[S.slideAccel] = layout.slideAccel ? 1 : 0;
  for (const [rod, y] of Object.entries(layout.rods ?? {})) {
    const { travel } = RODS[Number(rod)];
    s[rodBase(Number(rod)) + R.y] = toUnits(clamp(y, -travel, travel));
  }
  return s;
}

/** Checks a state that came from a file or the network. */
export function isValidState(values: ArrayLike<number>): boolean {
  if (values.length !== STATE_SIZE) return false;
  for (let i = 0; i < values.length; i++) {
    if (!Number.isInteger(values[i]) || values[i] !== (values[i] | 0)) return false;
  }
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const b = rodBase(rod);
    if (Math.abs(values[b + R.y]) > toUnits(RODS[rod].travel)) return false;
    if (Math.abs(values[b + R.angle]) > ROD_MAX_ANGLE) return false;
    if (Math.abs(values[b + R.target]) > ROD_MAX_ANGLE) return false;
  }
  if (values[S.slideAccel] !== 0 && values[S.slideAccel] !== 1) return false;
  return true;
}
