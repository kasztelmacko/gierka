import { expect, test } from 'bun:test';
import {
  createInput,
  createState,
  hashState,
  MAX_SCORE,
  R,
  RODS,
  rodBase,
  S,
  type SimState,
  START_LAYOUT,
  step,
  STRANDED_TICKS,
  TICK_RATE,
  tossBall,
  toUnits,
} from '../src/core/index.ts';
import { ballSpeed, ballX, ballY, random } from './helpers.ts';

const input = createInput();
/** Lets the ball run until it lies still, for at most eight seconds. */
function settle(s: SimState): void {
  for (let i = 0; i < 8 * TICK_RATE; i++) {
    step(s, input);
    if (i > TICK_RATE / 2 && ballSpeed(s) === 0) return;
  }
}

/** Rows as players count them, by their distance from the halfway line: 3, 4, 2, 1. */
const RANK = [3, 4, 2, 1];
const zone = (x: number) => Math.min(3, Math.floor(Math.abs(x) / 150));

test('both sides are as likely, and rows 3, 4, 2 and 1 get the ball less and less often', () => {
  const s = createState(START_LAYOUT);
  const next = random(1);
  const share: Record<number, number> = {};
  let right = 0;
  const total = 100_000;
  for (let i = 0; i < total; i++) {
    const x = tossBall(s, Math.floor(next() * 2 ** 32));
    if (x > 0) right++;
    const row = RANK[zone(x)];
    share[row] = (share[row] ?? 0) + 1 / total;
  }
  expect(right / total).toBeCloseTo(0.5, 2);
  // Of both teams together.
  expect(Math.abs(share[3] - 0.48)).toBeLessThan(0.02);
  expect(Math.abs(share[4] - 0.34)).toBeLessThan(0.02);
  expect(Math.abs(share[2] - 0.14)).toBeLessThan(0.02);
  expect(Math.abs(share[1] - 0.03)).toBeLessThan(0.01);
});

test('the ball stops at the row it was thrown to, wherever the upright rows stand', () => {
  const next = random(2);
  let arrived = 0;
  let playable = 0;
  const total = 300;
  for (let i = 0; i < total; i++) {
    const s = createState(START_LAYOUT);
    RODS.forEach(({ travel }, rod) => {
      const y = toUnits((next() * 2 - 1) * travel);
      s[rodBase(rod) + R.y] = s[rodBase(rod) + R.slideTarget] = y;
    });
    const x = tossBall(s, Math.floor(next() * 2 ** 32));
    settle(s);
    for (let i = 0; i <= STRANDED_TICKS; i++) step(s, input);
    if (s[S.goalTimer] === 0) playable++;
    if (zone(ballX(s)) === zone(x) && ballX(s) * x > 0) arrived++;
  }
  expect(arrived / total).toBeGreaterThan(0.95);
  expect(playable / total).toBeGreaterThan(0.98);
});

test('the ball lands in the middle', () => {
  for (let seed = 0; seed < 100; seed++) {
    const s = createState(START_LAYOUT);
    tossBall(s, seed);
    while (s[S.ballVZ] <= 0) step(s, input);
    expect(Math.abs(ballX(s))).toBeLessThan(3);
    expect(Math.abs(ballY(s))).toBeLessThan(33);
  }
});

test('the same seed gives the same toss', () => {
  const run = (seed: number) => {
    const s = createState(START_LAYOUT);
    tossBall(s, seed);
    settle(s);
    return hashState(s);
  };
  expect(run(5)).toBe(run(5));
  expect(run(5)).not.toBe(run(6));
});

test('a toss keeps the rows and the score, and ends the pause after a goal', () => {
  const s = createState({ ...START_LAYOUT, rods: { 3: 40 } });
  s[S.score_team_1] = 3;
  s[S.goalTimer] = 100;
  const rods = s.slice(S.rods);
  tossBall(s, 1);
  expect(s.slice(S.rods)).toEqual(rods);
  expect(s[S.score_team_1]).toBe(3);
  expect(s[S.goalTimer]).toBe(0);
  s[S.score_team_1] = MAX_SCORE;
  tossBall(s, 1);
  expect(s[S.score_team_1]).toBe(0);
});
