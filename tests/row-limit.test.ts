import { expect, test } from 'bun:test';
import { CONFIG } from '../src/config.ts';
import { createInput, FIELD_HALF_X, R, rodBase, RODS, S, TEAM_RODS, TICK_RATE, toMm, toUnits } from '../src/core/index.ts';
import { readLook } from '../src/net/look.ts';
import { isTimeUp, rowTime, World } from '../src/net/world.ts';

const ROW = TEAM_RODS[0][2];
const LIMIT = 15;
const { seconds: USUAL } = CONFIG.rowLimit;

/** A match with the ball at rest at the third row of team 1, 27 mm in front of its middle figure. */
function match(rowLimit: number = LIMIT) {
  const world = new World();
  world.rowLimit = rowLimit;
  world.toss(1);
  const lay = (x: number) => {
    for (const word of [S.ballY, S.ballVX, S.ballVY, S.ballVZ, S.ballWX, S.ballWY, S.ballWZ]) world.state[word] = 0;
    world.state[S.ballX] = toUnits(x);
    world.state[S.ballZ] = toUnits(17.5);
  };
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * TICK_RATE; i++) world.step(createInput());
  };
  const numbers = () => {
    const out: number[] = [];
    world.write(out);
    return out;
  };
  lay(RODS[ROW].x + 27);
  return { world, lay, run, numbers };
}

test('a row that has the ball for too long loses it, and a new one is thrown in after the countdown', () => {
  const { world, run, numbers } = match();
  world.state[rodBase(ROW) + R.y] = world.state[rodBase(ROW) + R.slideTarget] = toUnits(40);
  run(LIMIT - 0.5);
  expect(rowTime(numbers())!.rod).toBe(ROW);
  expect(rowTime(numbers())!.seconds).toBeCloseTo(LIMIT - 0.5, 1);
  expect(world.timeUp).toBe(false);
  run(0.6);
  expect([world.timeUp, isTimeUp(numbers()), rowTime(numbers())]).toEqual([true, true, null]);
  // Out of reach of all figures, and the rows go back.
  expect(toMm(world.state[S.ballX])).toBe(0);
  run(2);
  expect(world.state[rodBase(ROW) + R.y]).toBe(0);
  run(1);
  expect([world.timeUp, isTimeUp(numbers())]).toEqual([false, false]);
  expect(world.state[S.goalTimer]).toBe(0);
  expect([world.state[S.score_team_1], world.state[S.score_team_2]]).toEqual([0, 0]);
});

test('the time starts again at another row, also of the same team', () => {
  const { world, lay, run, numbers } = match();
  for (const rod of [ROW, TEAM_RODS[0][3], TEAM_RODS[1][1], ROW]) {
    lay(RODS[rod].x + 27);
    run(LIMIT - 2);
    expect(rowTime(numbers())!.rod).toBe(rod);
    expect(world.timeUp).toBe(false);
  }
});

test('a goal ends it, and is not mistaken for a row that took too long', () => {
  const { world, lay, run, numbers } = match();
  run(5);
  lay(FIELD_HALF_X + 20);
  run(0.1);
  expect(world.state[S.score_team_1]).toBe(1);
  expect([world.timeUp, isTimeUp(numbers()), rowTime(numbers())]).toEqual([false, false, null]);
});

test('the limit is as long as the game settings say, and off if they do not', () => {
  const { world, run } = match(4);
  run(3.9);
  expect(world.timeUp).toBe(false);
  run(0.2);
  expect(world.timeUp).toBe(true);
  expect(USUAL).toBe(0);
  for (const [saved, read] of [[undefined, USUAL], [true, USUAL], [false, USUAL], [0, 0], [15, 15], [7.4, 7], [-3, 0], [99, 30]]) {
    expect(readLook({ rowLimit: saved }).rowLimit).toBe(read as number);
  }
});

test('without the rule a row keeps the ball', () => {
  const { world, run, numbers } = match(0);
  run(LIMIT + 2);
  expect(world.state[S.goalTimer]).toBe(0);
  expect(rowTime(numbers())).toBeNull();
});

test('a browser that reads the numbers of the server plays on the same', () => {
  const { world, run, numbers } = match();
  run(LIMIT - 1);
  const browser = new World();
  browser.rowLimit = LIMIT;
  browser.read(numbers());
  for (let i = 0; i < 2 * TICK_RATE; i++) for (const one of [world, browser]) one.step(createInput());
  expect(browser.timeUp).toBe(true);
  expect(browser.state).toEqual(world.state);
});
