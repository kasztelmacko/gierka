import {
  FIGURE_INERTIA, FIGURE_MASS, FREE_DRAG, FREE_SLIDE_FRICTION, FREE_SPIN_FRICTION, GOAL_PAUSE_TICKS, HAND_ACCEL,
  LEG_LENGTH, POS_ONE, PRESS_TRAVEL, RAD_PER_UNIT, ROD_COUNT, ROD_MAX_ANGLE, ROD_MAX_SPIN, RODS, ROWS_GLIDE_TICKS,
  ROWS_STAY_TICKS, SHAFT_INERTIA, SHAFT_MASS, SLIDE_INPUT_ONE, SLIDE_MAX, SPIN_INPUT_SHIFT, TURN,
} from './constants.ts';
import { pushPerRadian } from './foot-front.ts';
import { I, type TickInput } from './input.ts';
import { clamp, round } from './math.ts';
import { R, rodBase, S, type SimState, toMm, toUnits } from './state.ts';

// How the rows move: after the hand that holds them, by themselves, and back to the middle when the ball is gone.

/** How far a hand winds up a row against a trapped ball: a turn, and a slide in position units. */
const PRESS_UNITS = PRESS_TRAVEL / LEG_LENGTH / RAD_PER_UNIT;
const PRESS_SLIDE = PRESS_TRAVEL * POS_ONE;

export const ROD_MASS = RODS.map(({ count }) => SHAFT_MASS + FIGURE_MASS * count);
export const ROD_INERTIA = RODS.map(({ count }) => SHAFT_INERTIA + FIGURE_INERTIA * count);

// What follows is written anew in every step before it is read, so it is no hidden state.

/** Pose of each rod at the start of the tick and its motion over the tick. */
export const poseY = new Float64Array(ROD_COUNT);
export const poseA = new Float64Array(ROD_COUNT);
export const moveY = new Float64Array(ROD_COUNT);
export const moveA = new Float64Array(ROD_COUNT);
export const heldRod = new Uint8Array(ROD_COUNT);
/** Rods whose slide the ball stopped in this tick. */
export const slideStopped = new Uint8Array(ROD_COUNT);
/** How far the hand has wound up the slide of a row that pinches the ball, in position units. */
const slideWound = new Int32Array(ROD_COUNT);

/** Speed left after one tick of constant plus speed-dependent friction. */
function brake(v: number, constant: number): number {
  const slower = Math.max(0, Math.abs(v) * (1 - FREE_DRAG) - constant);
  return v < 0 ? -slower : slower;
}

/** The same as HAND_ACCEL, in position units. */
const ACCEL = HAND_ACCEL * POS_ONE;
/**
 * Distance the foot moves the ball for each unit of turn, in position units. Measured like
 * this, turning is as heavy as sliding.
 */
const pushPerUnit = (angle: number) => pushPerRadian(angle * RAD_PER_UNIT) * RAD_PER_UNIT * POS_ONE;

/**
 * Fastest speed of the hand since the rod last caught up with it. The rod catches up at no
 * more than this, so that a ball never leaves faster than the hand has moved.
 */
function handReach(reach: number, behind: number, asked: number): number {
  const catchingUp = behind !== 0 && behind > 0 === asked >= 0;
  return catchingUp || asked === 0 ? Math.max(reach, Math.abs(asked)) : Math.abs(asked);
}

/** Speed of a held rod that is this far from where the hand has put it. */
function follow(distance: number, speed: number, reach: number): number {
  const along = Math.max(0, distance < 0 ? -speed : speed);
  const size = Math.min(Math.abs(distance), reach, along + ACCEL);
  return round(distance < 0 ? -size : size);
}

/**
 * A held rod goes where the mouse puts it, as fast as its weight allows. A rod nobody
 * holds keeps its momentum and is slowed only by its bearings.
 */
export function moveRods(s: SimState, input: TickInput): void {
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const command = rod * I.size;
    const slide = clamp(input[command + I.slide], -SLIDE_INPUT_ONE, SLIDE_INPUT_ONE);
    const held = input[command + I.hold] !== 0 || slide !== 0;
    startRod(rod, held);
    turnRod(s, rod, input[command + I.spin] * SPIN_INPUT_SHIFT);
    slideRod(s, rod, toUnits((slide / SLIDE_INPUT_ONE) * SLIDE_MAX));
    s[rodBase(rod) + R.held] = held ? 1 : 0;
  }
}

function startRod(rod: number, held: boolean): void {
  heldRod[rod] = held ? 1 : 0;
  slideStopped[rod] = 0;
  slideWound[rod] = 0;
}

/** Sets how far a rod turns in this tick. The hand asks for this many units more. */
function turnRod(s: SimState, rod: number, asked: number): void {
  const b = rodBase(rod);
  const angle = s[b + R.angle];
  let target = s[b + R.target];
  let spin: number;
  if (heldRod[rod] !== 0) {
    const hand = round(asked * pushPerUnit(target + asked / 2));
    const reach = handReach(s[b + R.spinReach], target - angle, hand);
    s[b + R.spinReach] = Math.min(reach, SLIDE_MAX * POS_ONE);
    target += asked;
    const per = pushPerUnit(angle);
    const gap = target - angle;
    const turn = follow(gap * per, s[b + R.spin] * per, s[b + R.spinReach]) / per;
    // Lands exactly where the hand is, without a rounding remainder.
    spin = clamp(Math.abs(gap - turn) * per < 1 ? gap : round(turn), -ROD_MAX_SPIN, ROD_MAX_SPIN);
  } else {
    spin = round(brake(s[b + R.spin], FREE_SPIN_FRICTION / RAD_PER_UNIT));
    target = angle + spin;
  }
  const shift = wholeTurnBack(angle + spin);
  s[b + R.target] = target + shift;
  poseA[rod] = (angle + shift) * RAD_PER_UNIT;
  moveA[rod] = spin * RAD_PER_UNIT;
}

/** The whole turn that brings an angle back into the range that is stored, else 0. */
function wholeTurnBack(angle: number): number {
  if (angle > ROD_MAX_ANGLE) return -TURN;
  return angle < -ROD_MAX_ANGLE ? TURN : 0;
}

/** Sets how far a rod slides in this tick. The hand asks for this many units more. */
function slideRod(s: SimState, rod: number, asked: number): void {
  const b = rodBase(rod);
  const { travel } = RODS[rod];
  const from = s[b + R.y];
  let vy: number;
  if (heldRod[rod] !== 0) {
    const reach = handReach(s[b + R.slideReach], s[b + R.slideTarget] - from, asked);
    s[b + R.slideReach] = reach;
    const end = toUnits(travel);
    s[b + R.slideTarget] = clamp(s[b + R.slideTarget] + asked, -end, end);
    vy = toMm(follow(s[b + R.slideTarget] - from, s[b + R.vy], reach));
  } else {
    vy = brake(toMm(s[b + R.vy]), FREE_SLIDE_FRICTION);
  }
  poseY[rod] = toMm(from);
  moveY[rod] = clamp(poseY[rod] + vy, -travel, travel) - poseY[rod];
}

/** Share of the time that has passed while the rows go back after a goal or after the ball left play, or null if they do not. */
export function glideTime(s: SimState): number | null {
  // Not before the first toss of a match, when they stand there already.
  const ballGone = s[S.goalTimer] > 0 && s[S.stranded] !== 0;
  const time = (GOAL_PAUSE_TICKS - s[S.goalTimer] - ROWS_STAY_TICKS) / ROWS_GLIDE_TICKS;
  return ballGone && time >= 0 && time < 1 ? time : null;
}

/** Share of the way back to the middle that is left after this share of the time. Starts and ends gently. */
const wayLeft = (time: number) => 1 - time * time * (3 - 2 * time);

/**
 * Then the rows glide back to the middle, upright, whatever the hands do. This is one tick
 * of it, which starts after this share of the time.
 */
export function returnRods(s: SimState, time: number): void {
  const next = time + 1 / ROWS_GLIDE_TICKS;
  const keep = next < 1 ? wayLeft(next) / wayLeft(time) : 0;
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const b = rodBase(rod);
    const angle = s[b + R.angle];
    // The nearest way up, so that a row never unwinds whole turns.
    const upright = round(angle / TURN) * TURN;
    const target = upright + round((angle - upright) * keep);
    const y = round(s[b + R.y] * keep);
    startRod(rod, true);
    poseY[rod] = toMm(s[b + R.y]);
    moveY[rod] = toMm(y) - poseY[rod];
    poseA[rod] = angle * RAD_PER_UNIT;
    moveA[rod] = (target - angle) * RAD_PER_UNIT;
    s[b + R.target] = target;
    s[b + R.slideTarget] = y;
    s[b + R.spinReach] = s[b + R.slideReach] = 0;
  }
}

/** Writes the pose and velocity the tick left on each rod. */
export function storeRods(s: SimState): void {
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const b = rodBase(rod);
    const { travel } = RODS[rod];
    const y = clamp(poseY[rod] + moveY[rod], -travel, travel);
    s[b + R.y] = toUnits(y);
    // Sliding that the ball prevents is lost, but for the pressure on a pinched ball. A free
    // rod is picked up where it is.
    if (slideStopped[rod] !== 0 || heldRod[rod] === 0) s[b + R.slideTarget] = s[b + R.y] + slideWound[rod];
    s[b + R.vy] = y === travel || y === -travel ? 0 : toUnits(moveY[rod]);
    const angle = round((poseA[rod] + moveA[rod]) / RAD_PER_UNIT);
    const shift = wholeTurnBack(angle);
    s[b + R.target] += shift;
    s[b + R.angle] = angle + shift;
    s[b + R.spin] = round(moveA[rod] / RAD_PER_UNIT);
  }
}

/** Gives a rod a new velocity from time t on, keeping the pose it has at t. */
export function setMotion(rod: number, vy: number, spin: number, t: number): void {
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

/** Keeps the hand's slide against a pinched ball, up to a limit. Returns how hard it presses, 0 to 1. */
export function windSlide(s: SimState, rod: number): number {
  const y = toUnits(poseY[rod] + moveY[rod]);
  slideWound[rod] = clamp(s[rodBase(rod) + R.slideTarget] - y, -PRESS_SLIDE, PRESS_SLIDE);
  return Math.abs(slideWound[rod]) / PRESS_SLIDE;
}

/** The same for a turn that a trapped ball prevents. */
export function windTurn(s: SimState, rod: number): number {
  const b = rodBase(rod);
  const angle = round((poseA[rod] + moveA[rod]) / RAD_PER_UNIT);
  const wound = clamp(s[b + R.target] - angle, -PRESS_UNITS, PRESS_UNITS);
  s[b + R.target] = round(angle + wound);
  return Math.abs(wound) / PRESS_UNITS;
}
