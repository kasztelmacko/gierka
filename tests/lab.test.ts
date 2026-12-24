import { expect, test } from 'bun:test';
import { labLayout, moveBall, pinBall } from '../src/client/lab.ts';
import { MouseStroke } from '../src/client/input/mouse-velocity.ts';
import {
  BALL_R,
  createInput,
  createState,
  FIELD_HALF_X,
  I,
  S,
  SPIN_INPUT_SHIFT,
  step,
  toMm,
} from '../src/core/index.ts';
import { LAB_ROD } from '../src/client/lab.ts';

test('a hit gives the ball a velocity, then the ball is put back at rest', () => {
  const state = createState(labLayout());
  const input = createInput();
  const startX = state[S.ballX];
  const startY = state[S.ballY];
  let hit = { vx: 0, vy: 0 };
  for (let i = 0; i < 40; i++) {
    input.fill(0);
    input[LAB_ROD * I.size + I.spin] = 80 * SPIN_INPUT_SHIFT;
    input[LAB_ROD * I.size + I.hold] = 1;
    step(state, input);
    const now = pinBall(state);
    if (now.vx !== 0 || now.vy !== 0) hit = now;
  }
  expect(Math.hypot(toMm(hit.vx), toMm(hit.vy))).toBeGreaterThan(0);
  expect(state[S.ballX]).toBe(startX);
  expect(state[S.ballY]).toBe(startY);
  expect(state[S.ballVX]).toBe(0);
  expect(state[S.ballVY]).toBe(0);
});

test('moving the ball also moves the spot that pinBall returns to', () => {
  const state = createState(labLayout());
  const startX = toMm(state[S.ballX]);
  const startY = toMm(state[S.ballY]);
  moveBall(state, 12, -8);
  expect(toMm(state[S.ballX])).toBeCloseTo(startX + 12, 5);
  expect(toMm(state[S.ballY])).toBeCloseTo(startY - 8, 5);
  state[S.ballVX] = 100;
  pinBall(state);
  expect(toMm(state[S.ballX])).toBeCloseTo(startX + 12, 5);
  expect(toMm(state[S.ballY])).toBeCloseTo(startY - 8, 5);
  moveBall(state, 10000, 0);
  expect(toMm(state[S.ballX])).toBeCloseTo(FIELD_HALF_X - BALL_R, 5);
});

test('a mouse stroke reports the distance and the time it took', () => {
  const stroke = new MouseStroke();
  stroke.note(80, 0, 10);
  stroke.note(80, 0, 30);
  const reading = stroke.read(30, 800);
  expect(reading.mm).toBeCloseTo((160 / 800) * 25.4, 6);
  expect(reading.ms).toBe(20);
  expect(stroke.read(200, 800)).toEqual({ mm: 0, ms: 0 });
  expect(stroke.read(200, 800, false).mm).toBeCloseTo((160 / 800) * 25.4, 6);
});
