import { afterEach, expect, test } from 'bun:test';
import {
  createInput,
  createState,
  getTune,
  resetTune,
  PHYSICS_VERSION,
  R,
  rodBase,
  runReplay,
  S,
  setTune,
  step,
  TICK_RATE,
  toMm,
  toUnits,
} from '../src/core/index.ts';
import { holdRod } from './helpers.ts';

afterEach(() => resetTune());

test('a free row takes more speed off a shot than a held row', () => {
  const shot = () => {
    const s = createState({ ball: [490 - 40, 0], rods: { 7: 0 } });
    s[S.ballVX] = toUnits(3500 / TICK_RATE);
    return s;
  };
  const free = shot();
  const held = shot();
  for (let i = 0; i < 8; i++) step(free, createInput());
  for (let i = 0; i < 8; i++) step(held, holdRod(7));
  expect(Math.abs(toMm(free[S.ballVX]))).toBeLessThan(Math.abs(toMm(held[S.ballVX])) - 1);
});

test('a fast ball lifts a held blocking row', () => {
  const s = createState({ ball: [490 - 40, 0], rods: { 7: 0 } });
  s[S.ballVX] = toUnits(8000 / TICK_RATE);
  const before = s[rodBase(7) + R.angle];
  for (let i = 0; i < 8; i++) step(s, holdRod(7));
  expect(Math.abs(s[rodBase(7) + R.angle] - before)).toBeGreaterThan(1000);
});

test('a lower wall speed keeps less speed after a wall', () => {
  const lively = createState({ ball: [0, 300] });
  lively[S.ballVY] = Math.round(8 * 65536);
  for (let i = 0; i < 8; i++) step(lively, holdRod(0));
  setTune({ wallSpeedKeep: 0.5 });
  const dull = createState({ ball: [0, 300] });
  dull[S.ballVY] = Math.round(8 * 65536);
  for (let i = 0; i < 8; i++) step(dull, holdRod(0));
  expect(Math.abs(toMm(dull[S.ballVY]))).toBeLessThan(Math.abs(toMm(lively[S.ballVY])));
});

test('a recorded tune replays to the same hash', () => {
  setTune({ mouseBall: 1.5, freeSpeedKeep: 0.2 });
  const s = createState({ ball: [210, 85], rods: { 5: 55 } });
  const inputs = [];
  for (let i = 0; i < 30; i++) {
    const input = holdRod(5, 0, 30);
    step(s, input);
    inputs.push(input);
  }
  const recording = {
    format: 'pilkarzyk-replay' as const,
    physics: PHYSICS_VERSION,
    tickRate: 240,
    start: Array.from(createState({ ball: [210, 85], rods: { 5: 55 } })),
    inputs: inputs.map((input) => {
      const packed: number[] = [];
      for (let i = 0; i < input.length; i++) if (input[i] !== 0) packed.push(i, input[i]);
      return packed;
    }),
    finalHash: '',
    tune: { ...getTune() },
  };
  resetTune();
  const first = runReplay({ ...recording, finalHash: 'x' });
  const second = runReplay({ ...recording, finalHash: first.finalHash });
  expect(second.matches).toBe(true);
  expect(getTune().mouseBall).toBe(1);
});
