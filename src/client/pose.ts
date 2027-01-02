import { POS_ONE, R, RAD_PER_UNIT, ROD_COUNT, rodBase, S, type SimState, toMm } from '../core/index.ts';

// The ball and the rows as plain numbers, which Colyseus blends between two steps.

export type Pose = Record<string, number>;

const RODS = Array.from({ length: ROD_COUNT }, (_, rod) => rod);
const SLIDES = RODS.map((rod) => `slide${rod}`);
const SINES = RODS.map((rod) => `sine${rod}`);
const COSINES = RODS.map((rod) => `cosine${rod}`);

/** Everything that moves, as numbers that Colyseus can blend. An angle would jump at a full turn. */
export function poseOf(state: SimState): Pose {
  const pose: Pose = { x: toMm(state[S.ballX]), y: toMm(state[S.ballY]), z: toMm(state[S.ballZ]) };
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const angle = state[rodBase(rod) + R.angle] * RAD_PER_UNIT;
    pose[SLIDES[rod]] = toMm(state[rodBase(rod) + R.y]);
    pose[SINES[rod]] = Math.sin(angle);
    pose[COSINES[rod]] = Math.cos(angle);
  }
  return pose;
}

/** Puts blended numbers back into a state. */
export function showPose(pose: Pose, state: Float64Array): void {
  state[S.ballX] = pose.x * POS_ONE;
  state[S.ballY] = pose.y * POS_ONE;
  state[S.ballZ] = pose.z * POS_ONE;
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    state[rodBase(rod) + R.y] = pose[SLIDES[rod]] * POS_ONE;
    state[rodBase(rod) + R.angle] = Math.atan2(pose[SINES[rod]], pose[COSINES[rod]]) / RAD_PER_UNIT;
  }
}
