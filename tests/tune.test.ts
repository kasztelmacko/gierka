import { afterEach, expect, test } from 'bun:test';
import {
  createState,
  getTune,
  LEG_LENGTH,
  RAD_PER_UNIT,
  resetTune,
  PHYSICS_VERSION,
  runReplay,
  S,
  setTune,
  SITUATIONS,
  step,
  toMm,
} from '../src/core/index.ts';
import { holdRod } from './helpers.ts';

afterEach(() => resetTune());

test('a higher mouse-ball ratio sends the ball faster than the foot', () => {
  const shot = () => {
    const s = createState(SITUATIONS[0].layout(0));
    for (let i = 0; i < 40; i++) step(s, holdRod(5, -150));
    for (let i = 0; i < 100; i++) step(s, holdRod(5, 1800));
    return s;
  };
  const even = shot();
  setTune({ mouseBall: 2 });
  const faster = shot();
  const foot = Math.abs(even[S.shotSpin]) * RAD_PER_UNIT * LEG_LENGTH;
  expect(toMm(even[S.shotSpeed])).toBeGreaterThan(foot * 0.95);
  expect(toMm(faster[S.shotSpeed])).toBeGreaterThan(toMm(even[S.shotSpeed]) * 1.5);
});

test('a lower max ball speed scales a hit into that range', () => {
  const shot = () => {
    const s = createState(SITUATIONS[0].layout(0));
    for (let i = 0; i < 40; i++) step(s, holdRod(5, -150));
    for (let i = 0; i < 100; i++) step(s, holdRod(5, 1800));
    return toMm(s[S.shotSpeed]);
  };
  const full = shot();
  setTune({ maxSpeed: 10 });
  const scaled = shot();
  expect(full).toBeGreaterThan(0);
  expect(scaled).toBeGreaterThan(full * 0.45);
  expect(scaled).toBeLessThan(full * 0.55);
});

test('a recorded tune replays to the same hash', () => {
  setTune({ mouseBall: 1.5 });
  const s = createState({ ball: [210, 85], rods: { 5: 55 } });
  const inputs = [];
  for (let i = 0; i < 30; i++) {
    const input = holdRod(5, 0, 3000);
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
