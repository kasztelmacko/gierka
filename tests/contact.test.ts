import { expect, test } from 'bun:test';
import {
  createState,
  figureGap,
  R,
  rodBase,
  S,
  SLIDE_INPUT_ONE,
  step,
  toMm,
  TICK_RATE,
} from '../src/core/index.ts';
import { ballX, ballY, holdRod } from './helpers.ts';

const speed = (s: ReturnType<typeof createState>) =>
  Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY])) * TICK_RATE;

test('a front swing sends a still ball away from the figure', () => {
  const s = createState({ ball: [237, 0], rods: { 5: 0 } });
  for (let i = 0; i < 20; i++) step(s, holdRod(5, 900));
  expect(ballX(s)).toBeGreaterThan(250);
  expect(toMm(s[S.ballVX])).toBeGreaterThan(0);
});

test('a side slide gives a still ball a sideways impulse', () => {
  const s = createState({ ball: [210, 20], rods: { 5: 0 } });
  for (let i = 0; i < 6; i++) step(s, holdRod(5, 0, Math.round(0.2 * SLIDE_INPUT_ONE)));
  expect(ballY(s)).toBeGreaterThan(20);
  expect(toMm(s[S.ballVY])).toBeGreaterThan(0);
  expect(figureGap(s)).toBeGreaterThan(1);
});

test('an angled contact deflects the ball along the contact', () => {
  const s = createState({ ball: [228, 16], rods: { 5: 0 } });
  for (let i = 0; i < 12; i++) step(s, holdRod(5, 0, Math.round(0.25 * SLIDE_INPUT_ONE)));
  expect(Math.abs(toMm(s[S.ballVY]))).toBeGreaterThan(0.2);
  expect(speed(s)).toBeGreaterThan(50);
});

test('a moving ball deflects off a still figure', () => {
  const s = createState({ ball: [170, 0], rods: { 5: 0 } });
  s[S.ballVX] = Math.round(8 * 65536);
  const startVx = toMm(s[S.ballVX]);
  for (let i = 0; i < 20; i++) step(s, holdRod(5));
  expect(toMm(s[S.ballVX])).toBeLessThan(startVx);
  expect(ballX(s)).toBeLessThan(210);
});

test('holding the figure against the ball does not drag it along', () => {
  const s = createState({ ball: [210, 20], rods: { 5: 0 } });
  const slide = Math.round(0.15 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 3; i++) step(s, holdRod(5, 0, slide));
  for (let i = 0; i < 6; i++) {
    step(s, holdRod(5, 0, slide));
    expect(figureGap(s)).toBeGreaterThan(1);
    expect(Math.abs(toMm(s[S.ballVY]) - toMm(s[rodBase(5) + R.vy]))).toBeGreaterThan(0.4);
  }
});

test('the ball keeps its own motion after the figure moves away', () => {
  const s = createState({ ball: [237, 0], rods: { 5: 0 } });
  for (let i = 0; i < 12; i++) step(s, holdRod(5, 1200));
  const vx = toMm(s[S.ballVX]);
  const x = ballX(s);
  expect(vx).toBeGreaterThan(0);
  for (let i = 0; i < 6; i++) step(s, holdRod(5, 0));
  expect(ballX(s)).toBeGreaterThan(x);
  expect(toMm(s[S.ballVX])).toBeGreaterThan(0);
});

test('slow and fast side hits both send the ball away', () => {
  for (const share of [0.04, 0.35]) {
    const s = createState({ ball: [210, 20], rods: { 5: 0 } });
    for (let i = 0; i < 4; i++) step(s, holdRod(5, 0, Math.round(share * SLIDE_INPUT_ONE)));
    expect(ballY(s)).toBeGreaterThan(22);
    expect(toMm(s[S.ballVY])).toBeGreaterThan(0);
    expect(figureGap(s)).toBeGreaterThan(1);
  }
});
