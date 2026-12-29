import { expect, test } from 'bun:test';
import {
  createInput,
  createState,
  COUNT_TICKS,
  GOAL_PAUSE_TICKS,
  hashState,
  MAX_SCORE,
  R,
  RODS,
  ROWS_GLIDE_TICKS,
  ROWS_STAY_TICKS,
  rodBase,
  S,
  type SimState,
  START_LAYOUT,
  step,
  STRANDED_TICKS,
  TICK_RATE,
  tossBall,
  toMm,
  toUnits,
  TURN,
} from '../src/core/index.ts';
import { countAt } from '../src/client/countdown.ts';
import { Game } from '../src/client/game.ts';
import { InputQueue } from '../src/client/input/queue.ts';
import { RodControls } from '../src/client/input/rod-controls.ts';
import { parseSettings } from '../src/client/settings.ts';
import { ballSpeed, ballX, ballY, holdRod, random } from './helpers.ts';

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

test.each([2, 3, 4])('the ball stops at the row it was thrown to, wherever the upright rows stand (%i)', (seed) => {
  const next = random(seed);
  let arrived = 0;
  let playable = 0;
  const total = 100;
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
  expect(arrived / total).toBeGreaterThanOrEqual(0.95);
  expect(playable / total).toBeGreaterThanOrEqual(0.97);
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

test('after a goal the ball is thrown into the middle, and a finished match starts over', () => {
  const game = new Game(new InputQueue(), parseSettings(null), new RodControls());
  game.start(0);
  game.state[S.goalTimer] = 2;
  game.state[S.score_team_1] = MAX_SCORE;
  game.advance(1.5 * (1000 / TICK_RATE));
  expect(game.state[S.goalTimer]).toBe(1);
  game.advance(2.5 * (1000 / TICK_RATE));
  expect(game.state[S.goalTimer]).toBe(0);
  expect(game.state[S.score_team_1]).toBe(0);
  expect(Math.abs(ballX(game.state))).toBeLessThan(100);
  expect(toMm(game.state[S.ballZ])).toBeGreaterThan(100);
  expect(game.before).toEqual(game.state);
});

test('after a goal all rows glide back to the middle, upright, before the toss, but not after the ball left play', () => {
  const gliding = (s: SimState) => {
    const passed = GOAL_PAUSE_TICKS - s[S.goalTimer] - ROWS_STAY_TICKS;
    return passed >= 0 && passed < ROWS_GLIDE_TICKS;
  };
  /** The last tick of the pause, and the largest step of any row in it, in mm and turns. */
  const played = (layout: Parameters<typeof createState>[0], vx: number) => {
    const s = createState(layout);
    s[S.ballVX] = toUnits(vx);
    RODS.forEach((_, rod) => {
      s[rodBase(rod) + R.y] = s[rodBase(rod) + R.slideTarget] = toUnits(50);
      // Some are almost a turn and a half around.
      s[rodBase(rod) + R.angle] = s[rodBase(rod) + R.target] = rod % 2 ? 1_000_000 : 1.4 * TURN;
    });
    while (s[S.goalTimer] === 0) step(s, input);
    let slid = 0;
    let turned = 0;
    let waited = 0;
    while (s[S.goalTimer] > 1) {
      const last = s.slice();
      // Hands that go on pushing do not keep the rows away.
      step(s, gliding(s) ? holdRod(5, 200, 2000) : input);
      let moved = false;
      RODS.forEach((_, rod) => {
        const y = Math.abs(s[rodBase(rod) + R.y] - last[rodBase(rod) + R.y]);
        const angle = Math.abs(s[rodBase(rod) + R.angle] - last[rodBase(rod) + R.angle]);
        slid = Math.max(slid, toMm(y));
        turned = Math.max(turned, angle / TURN);
        moved ||= y + angle > 0;
      });
      waited = moved ? 0 : waited + 1;
    }
    const upright = RODS.every((_, rod) => s[rodBase(rod) + R.y] === 0 && s[rodBase(rod) + R.angle] % TURN === 0);
    step(s, input);
    expect(s[S.stranded]).toBe(0);
    return { s, slid, turned, waited, upright };
  };
  const goal = played({ ball: [570, 0] }, 6);
  expect(goal.s[S.score_team_1]).toBe(1);
  expect(goal.upright).toBe(true);
  // No jumps, and in place well before the ball.
  expect(goal.slid).toBeLessThan(0.3);
  expect(goal.turned).toBeLessThan(0.005);
  expect(goal.waited).toBeGreaterThan(1.5 * TICK_RATE);
  // Halfway between two rows no foot reaches the ball.
  const out = played({ ball: [150, 0] }, 0);
  expect(out.s[S.score_team_1]).toBe(0);
  expect(out.s[rodBase(4) + R.y]).toBe(toUnits(50));
});

test('a countdown of 3, 2, 1 ends when the new ball drops', () => {
  const s = createState({ ball: [570, 0] });
  s[S.ballVX] = toUnits(6);
  while (s[S.goalTimer] === 0) step(s, input);
  const shown: Record<number, number> = {};
  const order: number[] = [];
  while (s[S.goalTimer] > 0) {
    const count = countAt(s[S.goalTimer]);
    if (order.at(-1) !== count) order.push(count);
    shown[count] = (shown[count] ?? 0) + 1;
    step(s, input);
  }
  expect(order).toEqual([0, 3, 2, 1]);
  expect([shown[3], shown[2], shown[1]]).toEqual([COUNT_TICKS, COUNT_TICKS, COUNT_TICKS]);
  expect(countAt(0)).toBe(0);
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
