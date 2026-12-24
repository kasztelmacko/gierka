import { afterEach, expect, test } from 'bun:test';
import {
  createState,
  figureGap,
  getTune,
  LEG_LENGTH,
  RAD_PER_UNIT,
  resetTune,
  PHYSICS_VERSION,
  RODS,
  runReplay,
  S,
  setTune,
  SITUATIONS,
  SLIDE_INPUT_ONE,
  SLIDE_MAX,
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

test('a lower max ball speed also slows the ball on the table', () => {
  const run = () => {
    const s = createState(SITUATIONS[0].layout(0));
    for (let i = 0; i < 40; i++) step(s, holdRod(5, -150));
    let startX = 0;
    let startY = 0;
    let moving = 0;
    for (let i = 0; i < 80; i++) {
      const x = toMm(s[S.ballX]);
      const y = toMm(s[S.ballY]);
      step(s, holdRod(5, 1800));
      if (moving === 0 && Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY])) > 1) {
        startX = x;
        startY = y;
        moving = 1;
        continue;
      }
      if (moving > 0) {
        moving++;
        if (moving === 20) {
          return Math.hypot(toMm(s[S.ballX]) - startX, toMm(s[S.ballY]) - startY);
        }
      }
    }
    return 0;
  };
  const full = run();
  setTune({ maxSpeed: 10 });
  const scaled = run();
  expect(full).toBeGreaterThan(50);
  expect(scaled).toBeGreaterThan(full * 0.4);
  expect(scaled).toBeLessThan(full * 0.6);
});

test('a lower max ball speed still lets a slide carry the ball with the rod', () => {
  setTune({ maxSpeed: 10 });
  const share = 0.05;
  const slide = Math.round(share * SLIDE_INPUT_ONE);
  const s = createState({ ball: [210, 20], rods: { 5: 0 } });
  let peak = 0;
  for (let i = 0; i < 16; i++) {
    step(s, holdRod(5, 0, slide));
    peak = Math.max(peak, Math.abs(toMm(s[S.ballVY])));
  }
  const rodSpeed = share * SLIDE_MAX;
  expect(peak).toBeGreaterThan(rodSpeed * 0.98);
  expect(peak).toBeLessThan(rodSpeed * 1.02);
  expect(Math.abs(toMm(s[S.ballY]) - 20)).toBeGreaterThan(8);
});

test('a lower max ball speed does not snap the ball onto the rod', () => {
  setTune({ maxSpeed: 10 });
  const rod = 5;
  const scope = { rod, figure: 1 };
  const s = createState({ ball: [RODS[rod].x + 22, 6], rods: { [rod]: 25 } });
  let prevX = toMm(s[S.ballX]);
  let prevY = toMm(s[S.ballY]);
  for (let i = 0; i < 16; i++) {
    step(s, holdRod(rod, 400, 400), scope);
    const x = toMm(s[S.ballX]);
    const y = toMm(s[S.ballY]);
    expect(Math.hypot(x - prevX, y - prevY)).toBeLessThan(6);
    expect(x).toBeGreaterThan(RODS[rod].x + 8);
    prevX = x;
    prevY = y;
  }
  expect(figureGap(s, scope)).toBeLessThan(3);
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
