import { expect, test } from 'bun:test';
import { createState, S, START_LAYOUT, TICK_RATE, toUnits } from '../src/core/index.ts';
import { Touches } from '../src/server/touches.ts';

/** Speed per tick of a ball with this many km/h. */
const kmh = (speed: number) => toUnits((speed / 3.6) * 1000) / TICK_RATE;

function match() {
  const state = createState(START_LAYOUT);
  const touches = new Touches();
  const go = (steps: number, speed: number, ...rods: number[]) => {
    state[S.ballVX] = kmh(speed);
    for (let i = 0; i < steps; i++) touches.follow(state, rods.reduce((bits, rod) => bits | (1 << rod), 0));
  };
  return { state, touches, go };
}

test('the ball belongs to the row that touched it last', () => {
  const { state, touches, go } = match();
  go(50, 5);
  go(10, 5, 2);
  go(90, 5);
  go(20, 5, 2, 4);
  go(30, 5, 4);
  // A countdown counts for nobody, and neither does the new ball after it.
  state[S.goalTimer] = 100;
  go(100, 0);
  state[S.goalTimer] = 0;
  go(100, 5);
  expect([touches.time[2], touches.time[4]]).toEqual([120, 30]);
});

test('the best shot is the fastest ball that a row made faster', () => {
  const { touches, go } = match();
  go(5, 4);
  go(5, 12, 3);
  go(5, 20);
  go(5, 8);
  go(5, 9, 3);
  go(5, 15);
  expect(touches.best[3]).toBeCloseTo(20, 1);
  // The keeper stops a fast ball, which leaves slower than it came.
  go(5, 30);
  go(3, 30, 0);
  go(5, 25);
  expect(touches.best[0]).toBe(0);
});
