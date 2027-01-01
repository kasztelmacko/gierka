import { expect, test } from 'bun:test';
import { createInput, createState, RODS, S, step, TICK_RATE, toMm, toUnits } from '../src/core/index.ts';

// Between two rows, 75 mm from each, is a strip about 14 mm wide that no figure reaches.

const MIDDLES = RODS.slice(1).map(({ x }) => x - 75);
/** Half of the strip. */
const HALF = 6.9;

/** Rolls a ball from here with this velocity in mm/s until it stops or is out of play, and gives every place and speed. */
function roll(x: number, vx: number, vy: number) {
  const state = createState({ ball: [x, 60] });
  // The figures stay out of the way.
  for (const rod of RODS.keys()) if (RODS[rod].count !== 5) state.set(createState({ ball: [x, 60], rods: { [rod]: RODS[rod].travel } }).subarray(S.rods + rod * 9, S.rods + rod * 9 + 9), S.rods + rod * 9);
  const [ux, uy] = [toUnits(vx / TICK_RATE), toUnits(vy / TICK_RATE)];
  state[S.ballVX] = ux;
  state[S.ballVY] = uy;
  state[S.ballWX] = -uy / 17.5;
  state[S.ballWY] = ux / 17.5;
  const path: { x: number; vx: number; vy: number; speed: number }[] = [];
  // Long enough at rest to notice that it is out of play.
  let still = 0;
  for (let i = 0; i < 6 * TICK_RATE && still < TICK_RATE / 2 && state[S.goalTimer] === 0; i++) {
    step(state, createInput());
    const [nowX, nowY] = [state[S.ballVX], state[S.ballVY]].map((v) => toMm(v) * TICK_RATE);
    path.push({ x: toMm(state[S.ballX]), vx: nowX, vy: nowY, speed: Math.hypot(nowX, nowY) });
    still = path.at(-1)!.speed < 1 ? still + 1 : 0;
  }
  return { path, end: path.at(-1)!.x, dead: state[S.goalTimer] > 0 };
}

test('a slow ball across a strip comes out of it, between any two rows and both ways', () => {
  for (const middle of MIDDLES) {
    for (const way of [1, -1]) {
      for (const speed of [25, 40, 55, 70]) {
        const { end, dead } = roll(middle - way * 8, way * speed, 0);
        expect(dead).toBe(false);
        expect(Math.abs(end - middle)).toBeGreaterThan(HALF - 0.2);
      }
    }
  }
});

test('the ball never gets faster, turns or jumps in a strip', () => {
  for (const middle of MIDDLES) {
    for (const vx of [20, 45, 60, 65, 120]) {
      for (const vy of [0, 15, 40]) {
        const { path } = roll(middle - 9, vx, vy);
        for (let i = 2; i < path.length; i++) {
          // Further on it can bounce off a figure.
          if (Math.abs(path[i].x - middle) > 12) continue;
          expect(path[i].speed).toBeLessThan(path[i - 1].speed + 0.05);
          expect(path[i].x - path[i - 1].x).toBeLessThan(0.3);
          // It keeps its way. Rounding turns a slow ball by up to 3.6 degrees, anywhere on the pitch.
          if (path[i].speed > 15) expect(Math.abs(Math.atan2(path[i].vy, path[i].vx) - Math.atan2(vy, vx))).toBeLessThan(0.065);
        }
      }
    }
  }
});

test('a faster push always gets the ball at least as far', () => {
  // The other half of the table is the same.
  for (const middle of MIDDLES.slice(0, 4)) {
    let last = -Infinity;
    for (let speed = 10; speed <= 130; speed += 5) {
      const { end } = roll(middle - 12, speed, 0);
      expect(end).toBeGreaterThan(last - 0.3);
      last = end;
    }
  }
});

test('a ball that lies in a strip or rolls along it is still out of play', () => {
  expect(roll(0, 0, 0).end).toBeCloseTo(0, 1);
  for (const middle of MIDDLES) expect(roll(middle, 1.5, 50).dead).toBe(true);
});
