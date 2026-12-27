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
  TEAM_RODS,
  TICK_RATE,
  tossBall,
  type TossTarget,
  toUnits,
} from '../src/core/index.ts';
import { ballSpeed, ballX, ballY, random } from './helpers.ts';

const input = createInput();
const name = ({ team, row }: TossTarget) => `team ${team + 1} row ${row}`;

/** Lets the ball run until it lies still, for at most five seconds. */
function settle(s: SimState): void {
  for (let i = 0; i < 5 * TICK_RATE; i++) {
    step(s, input);
    if (i > TICK_RATE / 2 && ballSpeed(s) === 0) return;
  }
}

/** The row nearest to the ball, which is the one that can play it. */
function rowAtBall(s: SimState): string {
  const gaps = RODS.map(({ x }) => Math.abs(ballX(s) - x));
  const rod = gaps.indexOf(Math.min(...gaps));
  const team = RODS[rod].team;
  return `team ${team + 1} row ${TEAM_RODS[team].indexOf(rod) + 1}`;
}

test('45% go to row 3 and 5% to row 4 of either team', () => {
  const s = createState(START_LAYOUT);
  const counts: Record<string, number> = {};
  const next = random(1);
  const total = 200_000;
  for (let i = 0; i < total; i++) {
    const to = name(tossBall(s, Math.floor(next() * 2 ** 32)));
    counts[to] = (counts[to] ?? 0) + 1;
  }
  expect(Object.keys(counts)).toHaveLength(4);
  for (const team of [1, 2]) {
    expect(counts[`team ${team} row 3`] / total).toBeCloseTo(0.45, 2);
    expect(counts[`team ${team} row 4`] / total).toBeCloseTo(0.05, 2);
  }
});

test('the ball comes to rest at the row it was thrown to, wherever the upright rows stand', () => {
  const next = random(2);
  const seen = { 3: 0, 4: 0 };
  let arrived = 0;
  let total = 0;
  while (seen[4] < 25 || total < 150) {
    const s = createState(START_LAYOUT);
    RODS.forEach(({ travel }, rod) => {
      const y = toUnits((next() * 2 - 1) * travel);
      s[rodBase(rod) + R.y] = s[rodBase(rod) + R.slideTarget] = y;
    });
    const target = tossBall(s, Math.floor(next() * 2 ** 32));
    if (target.row === 3 && seen[3] >= 125) continue;
    seen[target.row]++;
    total++;
    settle(s);
    if (rowAtBall(s) === name(target)) arrived++;
    else console.log(`${name(target)} ended at ${ballX(s).toFixed(1)}, ${ballY(s).toFixed(1)}`);
  }
  expect(arrived / total).toBe(1);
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
