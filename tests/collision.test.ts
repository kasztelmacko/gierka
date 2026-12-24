import { describe, expect, test } from 'bun:test';
import {
  BALL_MAX_SPEED,
  BALL_R,
  createInput,
  createState,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  figureGap,
  GOAL_DEPTH,
  GOAL_HALF_Y,
  I,
  LEG_LENGTH,
  RAD_PER_UNIT,
  R,
  RODS,
  rodBase,
  S,
  SLIDE_INPUT_ONE,
  SLIDE_MAX,
  SPIN_INPUT_SHIFT,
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

/** Distance of the ball centre outside the playable area, goals included. */
function outside(s: SimState): number {
  const x = Math.abs(ballX(s));
  const y = Math.abs(ballY(s));
  if (x <= FIELD_HALF_X) return Math.max(y - (FIELD_HALF_Y - BALL_R), 0);
  return Math.max(y - (GOAL_HALF_Y - BALL_R), x - (FIELD_HALF_X + GOAL_DEPTH - BALL_R), 0);
}

describe('ball and walls', () => {
  test('a full-speed ball never leaves the table, whatever its path', () => {
    const next = random(11);
    for (let run = 0; run < 400; run++) {
      const s = createState({ ball: [next() * 80 - 40, (next() * 2 - 1) * 320] });
      const a = next() * 2 * Math.PI;
      shoot(s, BALL_MAX_SPEED * Math.cos(a), BALL_MAX_SPEED * Math.sin(a));
      for (let i = 0; i < 120; i++) {
        step(s, createInput());
        expect(outside(s)).toBeLessThan(0.05);
      }
    }
  });

  test('a ball at the goal mouth scores for the attacking team', () => {
    for (const [dir, score, other] of [
      [1, S.scoreBlack, S.scoreGreen],
      [-1, S.scoreGreen, S.scoreBlack],
    ]) {
      const s = createState({ ball: [dir * 530, 60] });
      shoot(s, dir * BALL_MAX_SPEED, 0);
      for (let i = 0; i < 5; i++) step(s, createInput());
      expect(s[score]).toBe(1);
      expect(s[other]).toBe(0);
    }
  });

  test('a wall hit takes a little speed off the ball', () => {
    const s = createState({ ball: [0, FIELD_HALF_Y - BALL_R - 1] });
    shoot(s, 0, 8);
    const before = speed(s);
    step(s, createInput());
    expect(ballY(s)).toBeLessThan(FIELD_HALF_Y - BALL_R);
    expect(toMm(s[S.ballVY])).toBeLessThan(0);
    const after = speed(s);
    expect(after).toBeLessThan(before * 0.72);
    expect(after).toBeGreaterThan(before * 0.6);
  });

  test('a ball wide of the goal bounces back', () => {
    const s = createState({ ball: [530, 105] });
    shoot(s, BALL_MAX_SPEED, 0);
    step(s, createInput());
    expect(s[S.scoreBlack]).toBe(0);
    expect(s[S.ballVX]).toBeLessThan(0);
  });

  test('a ball on the post is deflected', () => {
    const s = createState({ ball: [500, 88] });
    shoot(s, 20, 0);
    for (let i = 0; i < 4; i++) step(s, createInput());
    expect(Math.abs(toMm(s[S.ballVY]))).toBeGreaterThan(1);
  });

  test('after a goal the ball comes back to its spot at rest', () => {
    const s = createState({ ball: [530, 60] });
    shoot(s, 40, 0);
    for (let i = 0; i < 400; i++) step(s, createInput());
    expect(s[S.scoreBlack]).toBe(1);
    expect(s[S.goalTimer]).toBe(0);
    expect(ballX(s)).toBeCloseTo(530, 0);
    expect(speed(s)).toBe(0);
  });

  test('the raised corners bring the ball back into reach', () => {
    const s = createState({ ball: [540, 320] });
    for (let i = 0; i < 3 * TICK_RATE; i++) step(s, createInput());
    expect(Math.abs(ballX(s)) < 424 || Math.abs(ballY(s)) < 130).toBe(true);
  });
});

describe('ball and figures', () => {
  test('a still figure stops a full-speed ball from either side at every sub-tick offset', () => {
    for (const dir of [1, -1]) {
      for (let offset = 0; offset < 90; offset++) {
        const s = createState({ ball: [210 - dir * (60 + offset), 0] });
        // Leaves out the midfield rod, which is in the way on one side.
        s[rodBase(4) + R.y] = toUnits(60);
        shoot(s, dir * BALL_MAX_SPEED, 0);
        for (let i = 0; i < 4; i++) step(s, createInput());
        expect(dir * (ballX(s) - 210)).toBeLessThan(0);
      }
    }
  });

  test('the fastest flick never passes through the ball', () => {
    for (let mm = 24; mm <= 60; mm++) {
      const s = createState({ ball: [210 + mm, 0] });
      for (let i = 0; i < 40; i++) step(s, holdRod(5, -300));
      for (let i = 0; i < 8; i++) step(s, holdRod(5, 30000));
      expect(ballX(s) - 210).toBeGreaterThan(mm);
      expect(s[S.shotCount]).toBe(1);
    }
  });

  test('a ball at rest anywhere along the table can be played by some rod', () => {
    const dead: number[] = [];
    for (let x = -540; x <= 540; x += 2) {
      let moved = false;
      for (let rod = 0; rod < RODS.length; rod++) {
        for (const spin of [1500, -1500]) {
          const s = createState({ ball: [x, 0] });
          // Every other rod has a figure on the centre line already.
          if (RODS[rod].count === 2) s[rodBase(rod) + R.y] = toUnits(120);
          for (let i = 0; i < 60; i++) step(s, holdRod(rod, spin));
          for (let i = 0; i < 60; i++) step(s, holdRod(rod, -spin));
          if (Math.abs(ballX(s) - x) > 5) moved = true;
        }
      }
      if (!moved) dead.push(x);
    }
    expect(dead).toEqual([]);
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
      expect(s[S.shotSpeed]).toBeGreaterThan(last);
      last = s[S.shotSpeed];
    }
  });

  test('a sliding foot carries the ball when the ball is in front of it', () => {
    for (const share of [0.02, 0.05, 0.1, 0.2]) {
      const slide = Math.round(share * SLIDE_INPUT_ONE);
      const s = createState({ ball: [233.5, 0], rods: { 5: 0 } });
      const startY = ballY(s);
      for (let i = 0; i < 16; i++) step(s, holdRod(5, 0, slide));
      const rodY = toMm(s[rodBase(5) + R.y]);
      expect(ballY(s) - startY).toBeGreaterThan(rodY * 0.9);
      expect(Math.abs(ballY(s) - rodY)).toBeLessThan(3);
      expect(figureGap(s)).toBeLessThan(1);
    }
  });

  test('a ball beside the figure is not carried by a slide', () => {
    const s = createState({ ball: [210, 20], rods: { 5: 0 } });
    const startY = ballY(s);
    for (let i = 0; i < 24; i++) step(s, holdRod(5, 0, 400));
    const rodY = toMm(s[rodBase(5) + R.y]);
    expect(rodY).toBeGreaterThan(40);
    expect(ballY(s) - startY).toBeLessThan(rodY * 0.35);
    expect(figureGap(s)).toBeGreaterThan(1);
  });

  test('a small tilt still carries a ball in front of the figure', () => {
    const s = createState({ ball: [260.6, 0], rods: { 5: 0 } });
    s[rodBase(5) + R.angle] = s[rodBase(5) + R.target] = Math.floor((2 ** 24 * 20) / 360);
    const startY = ballY(s);
    for (let i = 0; i < 16; i++) step(s, holdRod(5, 0, 400));
    const rodY = toMm(s[rodBase(5) + R.y]);
    expect(ballY(s) - startY).toBeGreaterThan(rodY * 0.8);
    expect(figureGap(s)).toBeLessThan(2);
  });

  test('a pixel-slow turn keeps the ball with the figure', () => {
    const s = createState({ ball: [237, 0], rods: { 5: 0 } });
    const start = ballX(s);
    for (let i = 0; i < 12; i++) step(s, holdRod(5, 80));
    for (let i = 0; i < 30; i++) step(s, holdRod(5, 0));
    const foot = 210 + Math.sin(s[rodBase(5) + R.angle] * RAD_PER_UNIT) * LEG_LENGTH;
    expect(ballX(s) - start).toBeLessThan(12);
    expect(ballX(s) - foot).toBeLessThan(32);
    expect(speed(s)).toBeLessThan(20);
  });

  test('sliding with the ball on the corner of the leg adds only a little forward speed', () => {
    const s = createState({ ball: [228, 16], rods: { 5: 0 } });
    const slide = Math.round(0.2 * SLIDE_INPUT_ONE);
    let peakVx = 0;
    let peakVy = 0;
    for (let i = 0; i < 8; i++) {
      step(s, holdRod(5, 0, slide));
      peakVx = Math.max(peakVx, Math.abs(toMm(s[S.ballVX])));
      peakVy = Math.max(peakVy, Math.abs(toMm(s[S.ballVY])));
    }
    const slideSpeed = 0.2 * SLIDE_MAX;
    expect(peakVy).toBeGreaterThan(slideSpeed * 0.2);
    expect(peakVx).toBeLessThan(slideSpeed * 0.35);
    expect(peakVx).toBeLessThan(peakVy);
  });

  test('at the end of the body range the ball stays in reach and is not kicked', () => {
    for (const [rod, start, sign, spin] of [
      [5, 233.5, 1, 120],
      [2, -233.5, -1, -120],
    ] as const) {
      const s = createState({ ball: [start, 0], rods: { [rod]: 0 } });
      for (let i = 0; i < 300; i++) {
        const deg = (s[rodBase(rod) + R.angle] / 2 ** 24) * 360;
        if (Math.abs(deg) > 70) break;
        step(s, holdRod(rod, spin));
      }
      for (let i = 0; i < 40; i++) step(s, holdRod(rod, 0));
      const reach = sign * (ballX(s) - RODS[rod].x);
      expect(reach).toBeGreaterThan(60);
      expect(reach).toBeLessThan(75);
      expect(speed(s)).toBeLessThan(20);
      expect(figureGap(s)).toBeGreaterThan(1);
    }
  });

  test('a small tilt gives the ball the same mouse travel as the turn', () => {
    const s = createState({ ball: [233.5, 0], rods: { 5: 0 } });
    for (let i = 0; i < 200; i++) {
      const now = (s[rodBase(5) + R.angle] / 2 ** 24) * 360;
      step(s, holdRod(5, now < 27.6 ? 40 : 0));
    }
    const spin = 120;
    const omega = spin * 256 * RAD_PER_UNIT;
    step(s, holdRod(5, spin));
    const ball = Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY]));
    const travel = LEG_LENGTH * omega;
    expect(ball).toBeGreaterThan(travel * 0.95);
    expect(ball).toBeLessThan(travel * 1.05);
  });

  test('the same mouse travel gives the same ball speed from a slide and from a turn', () => {
    const travel = 0.4;
    const slide = createState({ ball: [233.5, 0], rods: { 5: 0 } });
    const turn = createState({ ball: [233.5, 0], rods: { 5: 0 } });
    const slideInput = Math.round((travel / SLIDE_MAX) * SLIDE_INPUT_ONE);
    const turnInput = Math.round(travel / (SPIN_INPUT_SHIFT * RAD_PER_UNIT * LEG_LENGTH));
    let slidePeak = 0;
    let turnPeak = 0;
    for (let i = 0; i < 8; i++) {
      step(slide, holdRod(5, 0, slideInput));
      step(turn, holdRod(5, turnInput));
      slidePeak = Math.max(slidePeak, Math.hypot(toMm(slide[S.ballVX]), toMm(slide[S.ballVY])));
      turnPeak = Math.max(turnPeak, Math.hypot(toMm(turn[S.ballVX]), toMm(turn[S.ballVY])));
    }
    expect(slidePeak).toBeGreaterThan(travel * 0.95);
    expect(turnPeak).toBeGreaterThan(travel * 0.95);
    expect(turnPeak).toBeLessThan(slidePeak * 1.08);
    expect(slidePeak).toBeLessThan(turnPeak * 1.08);
  });

  test('a corner hit sends the ball toward that corner', () => {
    const s = createState({ ball: [233, 16], rods: { 5: 0 } });
    for (let i = 0; i < 6; i++) step(s, holdRod(5, -200));
    for (let i = 0; i < 10; i++) step(s, holdRod(5, 1800));
    expect(s[S.shotCount]).toBeGreaterThan(0);
    expect(Math.abs(toMm(s[S.ballVY]))).toBeGreaterThan(Math.abs(toMm(s[S.ballVX])) * 0.2);
  });

  test('a flick sends the ball at the speed of the foot', () => {
    const s = createState(SITUATIONS[0].layout(0));
    for (let i = 0; i < 40; i++) step(s, holdRod(5, -150));
    for (let i = 0; i < 100; i++) step(s, holdRod(5, 1800));
    expect(s[S.shotCount]).toBeGreaterThan(0);
    const foot = Math.abs(s[S.shotSpin]) * RAD_PER_UNIT * LEG_LENGTH;
    const ball = toMm(s[S.shotSpeed]);
    expect(ball).toBeGreaterThan(foot * 0.95);
    expect(ball).toBeLessThan(foot * 1.05);
  });

  test('sliding while shooting gives the ball sideways speed', () => {
    const s = createState(SITUATIONS[0].layout(0));
    const slide = 400;
    for (let i = 0; i < 2; i++) step(s, holdRod(5, 0, slide));
    for (let i = 0; i < 12; i++) step(s, holdRod(5, 900, slide));
    expect(toMm(s[S.ballVY])).toBeGreaterThan(0.3);
  });

  test('a slow ball is trapped, not bounced away', () => {
    const s = createState({ ball: [210 - 40, 0] });
    shoot(s, 0.8, 0);
    for (let i = 0; i < 200; i++) step(s, createInput());
    expect(speed(s)).toBeLessThan(20);
    expect(ballX(s)).toBeGreaterThan(180);
  });

  test('a fast ball bounces off a still figure instead of sticking to it', () => {
    const s = createState({ ball: [490 - 40, 0], rods: { 7: 0 } });
    shoot(s, 3500 / TICK_RATE, 0);
    for (let i = 0; i < 8; i++) step(s, createInput());
    expect(ballX(s)).toBeLessThan(490 - 40);
    expect(toMm(s[S.ballVX])).toBeLessThan(0);
  });

  test('a foot pressed on the ball pins it and drags it along', () => {
    const s = createState({ ball: [210 + 62, 0] });
    s[rodBase(5) + R.angle] = s[rodBase(5) + R.target] = Math.floor((2 ** 24 * 80) / 360);
    for (let i = 0; i < 120; i++) step(s, holdRod(5, -100));
    const angle = s[rodBase(5) + R.angle] / 2 ** 24;
    expect(angle).toBeGreaterThan(40 / 360);
    expect(ballX(s)).toBeCloseTo(272, 0);
    for (let i = 0; i < 60; i++) step(s, holdRod(5, -100, Math.round(0.6 * SLIDE_INPUT_ONE)));
    expect(ballY(s)).toBeGreaterThan(50);
    expect(ballX(s)).toBeCloseTo(272, 0);
  });

  test('a ball jammed against the side wall stops the rod', () => {
    // The outer attacker slides the ball into the wall and cannot go through it.
    const s = createState({ ball: [210, 300], rods: { 5: 60 } });
    for (let i = 0; i < 240; i++) step(s, holdRod(5, 0, SLIDE_INPUT_ONE));
    expect(figureGap(s)).toBeGreaterThan(-1);
    expect(toMm(s[rodBase(5) + R.y])).toBeLessThan(RODS[5].travel);
  });

  test('a rod slides at the speed it is asked for and stops at once', () => {
    const s = createState({ ball: [0, 300] });
    step(s, holdRod(5, 0, SLIDE_INPUT_ONE));
    expect(toMm(s[rodBase(5) + R.vy])).toBeCloseTo(SLIDE_MAX, 4);
    const before = toMm(s[rodBase(5) + R.y]);
    step(s, holdRod(5, 0, Math.round(0.12 * SLIDE_INPUT_ONE)));
    expect(toMm(s[rodBase(5) + R.y]) - before).toBeCloseTo(SLIDE_MAX * 0.12, 3);
    step(s, holdRod(5));
    expect(s[rodBase(5) + R.vy]).toBe(0);
  });

  test('wild play keeps the ball on the table and out of the figures', () => {
    let shots = 0;
    let ticks = 0;
    let squeezed = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = createState(SITUATIONS[seed % SITUATIONS.length].layout((seed % 2) as 0 | 1));
      const inputs = wildInputs(seed);
      const respawn = random(seed);
      for (let i = 0; i < 5000; i++) {
        if (i % 200 === 199) {
          const a = respawn() * 2 * Math.PI;
          shoot(s, BALL_MAX_SPEED * respawn() * Math.cos(a), BALL_MAX_SPEED * respawn() * Math.sin(a));
        }
        const waiting = s[S.goalTimer] > 0;
        step(s, inputs());
        expect(outside(s)).toBeLessThan(0.05);
        // The ball may be put back on its spot inside a figure; it is pushed out at once.
        if (waiting) continue;
        ticks++;
        const gap = figureGap(s);
        // Two feet from opposite sides can squeeze the ball for a moment.
        expect(gap).toBeGreaterThan(-BALL_R / 2);
        if (gap < -0.3) squeezed++;
      }
      shots += s[S.shotCount];
    }
    expect(shots).toBeGreaterThan(100);
    expect(squeezed / ticks).toBeLessThan(0.001);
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
