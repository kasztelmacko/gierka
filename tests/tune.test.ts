import { afterEach, expect, test } from 'bun:test';
import {
  createState,
  getTune,
  resetTune,
  PHYSICS_VERSION,
  runReplay,
  S,
  setTune,
  step,
  toMm,
} from '../src/core/index.ts';
import { holdRod } from './helpers.ts';

afterEach(() => resetTune());

test('stickiness stops a carried ball when the rod stops', () => {
  const loose = createState({ ball: [210, 85], rods: { 5: 55 } });
  for (let i = 0; i < 12; i++) step(loose, holdRod(5, 0, 20));
  for (let i = 0; i < 8; i++) step(loose, holdRod(5, 0, 0));
  setTune({ stickiness: 1 });
  const held = createState({ ball: [210, 85], rods: { 5: 55 } });
  for (let i = 0; i < 12; i++) step(held, holdRod(5, 0, 20));
  for (let i = 0; i < 8; i++) step(held, holdRod(5, 0, 0));
  expect(Math.abs(toMm(held[S.ballVY]))).toBeLessThan(Math.abs(toMm(loose[S.ballVY])) - 0.2);
});

test('a lower hit speed keeps less speed after a wall', () => {
  const lively = createState({ ball: [0, 300] });
  lively[S.ballVY] = Math.round(8 * 65536);
  for (let i = 0; i < 8; i++) step(lively, holdRod(0));
  setTune({ hitSpeedKeep: 0.5 });
  const dull = createState({ ball: [0, 300] });
  dull[S.ballVY] = Math.round(8 * 65536);
  for (let i = 0; i < 8; i++) step(dull, holdRod(0));
  expect(Math.abs(toMm(dull[S.ballVY]))).toBeLessThan(Math.abs(toMm(lively[S.ballVY])));
});

test('a recorded tune replays to the same hash', () => {
  setTune({ mouseBall: 1.5, stickiness: 0.4 });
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
