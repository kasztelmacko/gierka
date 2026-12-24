import { describe, expect, test } from 'bun:test';
import {
  BALL_MAX_SPEED,
  BALL_R,
  createInput,
  createState,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  figureGap,
  GOAL_HALF_Y,
  I,
  LEG_LENGTH,
  RAD_PER_UNIT,
  R,
  RODS,
  rodBase,
  S,
  SLIDE_INPUT_ONE,
  SITUATIONS,
  step,
  type SimState,
  TICK_RATE,
  toMm,
  toUnits,
} from '../src/core/index.ts';
import { ballX, ballY, holdRod, random, wildInputs } from './helpers.ts';

function shoot(s: SimState, vx: number, vy: number): void {
  s[S.ballVX] = toUnits(vx);
  s[S.ballVY] = toUnits(vy);
}

const speed = (s: SimState) => Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY])) * TICK_RATE;

function outside(s: SimState): number {
  const x = Math.abs(ballX(s));
  const y = Math.abs(ballY(s));
  if (x <= FIELD_HALF_X) return Math.max(y - (FIELD_HALF_Y - BALL_R), 0);
  return Math.max(y - (GOAL_HALF_Y - BALL_R), x - (FIELD_HALF_X + 90 - BALL_R), 0);
}

describe('ball and walls', () => {
  test('a full-speed ball never leaves the table, whatever its path', () => {
    const next = random(11);
    for (let run = 0; run < 24; run++) {
      const s = createState({ ball: [next() * 80 - 40, (next() * 2 - 1) * 320] });
      const a = next() * 2 * Math.PI;
      shoot(s, Math.cos(a) * BALL_MAX_SPEED, Math.sin(a) * BALL_MAX_SPEED);
      for (let i = 0; i < 400; i++) {
        step(s, createInput());
        expect(outside(s)).toBeLessThan(1);
      }
    }
  });

  test('a ball at the goal mouth scores for the attacking team', () => {
    for (const dir of [-1, 1]) {
      const s = createState({ ball: [dir * 530, 60] });
      shoot(s, dir * 2000 / TICK_RATE, 0);
      for (let i = 0; i < 80; i++) step(s, createInput());
      expect(s[dir > 0 ? S.scoreBlack : S.scoreGreen]).toBe(1);
    }
  });

  test('a ball wide of the goal bounces back', () => {
    const s = createState({ ball: [530, 200] });
    shoot(s, 2000 / TICK_RATE, 0);
    for (let i = 0; i < 40; i++) step(s, createInput());
    expect(ballX(s)).toBeLessThan(530);
    expect(toMm(s[S.ballVX])).toBeLessThan(0);
  });

  test('after a goal the ball comes back to its spot at rest', () => {
    const s = createState({ ball: [530, 60] });
    shoot(s, 2000 / TICK_RATE, 0);
    for (let i = 0; i < 80; i++) step(s, createInput());
    expect(s[S.goalTimer]).toBeGreaterThan(0);
    for (let i = 0; i < 400; i++) step(s, createInput());
    expect(s[S.goalTimer]).toBe(0);
    expect(ballX(s)).toBeCloseTo(530, 0);
    expect(speed(s)).toBe(0);
  });
});

describe('ball and bodies', () => {
  test('a still body stops a ball coming at it', () => {
    const s = createState({ ball: [210 - 60, 0], rods: { 5: 0 } });
    shoot(s, 800 / TICK_RATE, 0);
    for (let i = 0; i < 40; i++) step(s, createInput());
    expect(ballX(s)).toBeLessThan(210);
  });

  test('the fastest flick never passes through the ball', () => {
    for (let mm = 0; mm < 40; mm += 4) {
      const s = createState({ ball: [210 + mm, 0], rods: { 5: 0 } });
      for (let i = 0; i < 40; i++) step(s, holdRod(5, -300));
      for (let i = 0; i < 8; i++) step(s, holdRod(5, 30000));
      expect(figureGap(s)).toBeGreaterThan(-BALL_R);
    }
  });

  test('a rod keeps turning past the top instead of stopping there', () => {
    const s = createState({ ball: [0, 300] });
    const start = s[rodBase(5) + R.angle];
    for (let i = 0; i < 40; i++) step(s, holdRod(5, 4000));
    const mid = s[rodBase(5) + R.angle];
    expect(mid).toBeGreaterThan(start + 2 ** 23);
    for (let i = 0; i < 40; i++) step(s, holdRod(5, 4000));
    expect(s[rodBase(5) + R.angle]).toBeGreaterThan(mid);
    expect(s[rodBase(5) + R.angle] - start).toBeGreaterThan(2 ** 24);
  });

  test('a harder flick shoots harder', () => {
    let last = 0;
    for (const spin of [800, 1200, 1800, 2700, 4000]) {
      const s = createState(SITUATIONS[0].layout(0));
      for (let i = 0; i < 40; i++) step(s, holdRod(5, -150));
      for (let i = 0; i < 100; i++) step(s, holdRod(5, spin));
      expect(speed(s)).toBeGreaterThan(last);
      last = speed(s);
    }
  });

  test('a flick sends the ball forward from the body', () => {
    const s = createState(SITUATIONS[0].layout(0));
    for (let i = 0; i < 40; i++) step(s, holdRod(5, -150));
    for (let i = 0; i < 100; i++) step(s, holdRod(5, 1800));
    expect(s[S.shotCount]).toBeGreaterThan(0);
    expect(toMm(s[S.ballVX])).toBeGreaterThan(0);
    const foot = Math.abs(s[S.shotSpin]) * RAD_PER_UNIT * LEG_LENGTH;
    expect(toMm(s[S.shotSpeed])).toBeGreaterThan(foot * 0.3);
  });

  test('a rod slides at the speed it is asked for and stops at once', () => {
    const s = createState({ ball: [0, 300] });
    step(s, holdRod(5, 0, SLIDE_INPUT_ONE));
    expect(toMm(s[rodBase(5) + R.y])).toBeGreaterThan(0);
    step(s, holdRod(5));
    expect(s[rodBase(5) + R.vy]).toBe(0);
  });

  test('wild play keeps the ball on the table', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const s = createState(SITUATIONS[seed % SITUATIONS.length].layout((seed % 2) as 0 | 1));
      const inputs = wildInputs(seed);
      for (let i = 0; i < 800; i++) {
        step(s, inputs());
        expect(outside(s)).toBeLessThan(2);
      }
    }
  });
});

test('a rod let go stays where the mouse left it, then hangs upright again', () => {
  const s = createState({ ball: [0, 0] });
  for (let i = 0; i < 4; i++) step(s, holdRod(5, 5000));
  const released = s[rodBase(5) + R.angle];
  step(s, createInput());
  expect(s[rodBase(5) + R.angle]).toBeLessThan(released);
  for (let i = 0; i < TICK_RATE; i++) step(s, createInput());
  expect(s[rodBase(5) + R.angle]).toBe(0);
});

test('two rods can be flicked in the same tick, each by its own amount', () => {
  const alone = [3, 5].map((rod, i) => {
    const s = createState({ ball: [0, 300] });
    for (let t = 0; t < 10; t++) step(s, holdRod(rod, [500, -900][i]));
    return s[rodBase(rod) + R.angle];
  });
  const s = createState({ ball: [0, 300] });
  const both = holdRod(3, 500);
  both.set(holdRod(5, -900).subarray(5 * I.size, 6 * I.size), 5 * I.size);
  for (let t = 0; t < 10; t++) step(s, both);
  expect([3, 5].map((rod) => s[rodBase(rod) + R.angle])).toEqual(alone);
  expect(alone[0]).toBeGreaterThan(0);
  expect(alone[1]).toBeLessThan(0);
});

test('input flags address one rod only', () => {
  const s = createState({ ball: [0, 0] });
  const input = createInput();
  input[3 * I.size + I.hold] = 1;
  input[3 * I.size + I.spin] = 500;
  for (let i = 0; i < 10; i++) step(s, input);
  RODS.forEach((_, rod) => {
    expect(s[rodBase(rod) + R.angle] !== 0).toBe(rod === 3);
  });
});
