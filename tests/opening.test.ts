import { expect, test } from 'bun:test';
import { createInput, GOAL_PAUSE_TICKS, I, ROD_COUNT, S, toMm } from '../src/core/index.ts';
import { isOpening, World } from '../src/net/world.ts';

test('no ball is shown or can be touched until the first toss, whatever the rows do', () => {
  const world = new World();
  world.seed = 7;
  world.open();
  const input = createInput();
  expect(isOpening(world.state)).toBe(true);
  for (let i = 1; i < GOAL_PAUSE_TICKS; i++) {
    for (let rod = 0; rod < ROD_COUNT; rod++) {
      input[rod * I.size + I.spin] = rod % 2 ? 60 : -60;
      input[rod * I.size + I.slide] = i % 400 < 200 ? 40 : -40;
    }
    expect(world.step(input)).toBe(false);
    expect(isOpening(world.state)).toBe(true);
    expect(Math.hypot(toMm(world.state[S.ballX]), toMm(world.state[S.ballY]))).toBeLessThan(1);
  }
  expect(world.step(input)).toBe(true);
  expect(isOpening(world.state)).toBe(false);
  expect(Math.hypot(toMm(world.state[S.ballX]), toMm(world.state[S.ballY]))).toBeLessThan(70);
  expect(toMm(world.state[S.ballZ])).toBeGreaterThan(100);
});

test('the ball stays in sight in a later pause, also after a toss that came early', () => {
  const world = new World();
  world.open();
  for (let i = 0; i < 100; i++) world.step(createInput());
  world.toss(3);
  expect(isOpening(world.state)).toBe(false);
  world.step(createInput());
  world.state[S.goalTimer] = GOAL_PAUSE_TICKS;
  expect(isOpening(world.state)).toBe(false);
});
