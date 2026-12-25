import { expect, test } from 'bun:test';
import {
  ENEMY_ROD,
  LAB_SCOPE,
  labLayout,
  moveBall,
  pinBall,
  PLAY_SCOPE,
  playLayout,
  predictPath,
} from '../src/client/lab.ts';
import { MouseStroke } from '../src/client/input/mouse-velocity.ts';
import {
  BALL_R,
  createInput,
  createState,
  degToAngle,
  FIELD_HALF_X,
  I,
  R,
  rodBase,
  S,
  SLIDE_INPUT_ONE,
  SPIN_INPUT_SHIFT,
  step,
  toMm,
  toUnits,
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
    step(state, input, LAB_SCOPE);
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

test('a side slide gives the pinned ball a velocity along the slide', () => {
  const state = createState(labLayout());
  state[S.ballX] = state[S.spotX] = toUnits(210);
  state[S.ballY] = state[S.spotY] = toUnits(20);
  const input = createInput();
  input[LAB_ROD * I.size + I.hold] = 1;
  input[LAB_ROD * I.size + I.slide] = Math.round(0.05 * SLIDE_INPUT_ONE);
  let hit = { vx: 0, vy: 0 };
  for (let i = 0; i < 16; i++) {
    step(state, input, LAB_SCOPE);
    const now = pinBall(state);
    if (now.vx !== 0 || now.vy !== 0) hit = now;
  }
  expect(toMm(hit.vy)).toBeGreaterThan(0);
  expect(Math.hypot(toMm(hit.vx), toMm(hit.vy))).toBeGreaterThan(0);
});

test('a predicted path starts from the ball, even after it has left its spot', () => {
  const state = createState(labLayout());
  state[S.spotX] = toUnits(160);
  state[S.spotY] = toUnits(0);
  state[S.ballX] = toUnits(300);
  state[S.ballY] = toUnits(40);
  const path = predictPath(state, toUnits(8), 0);
  expect(path[0][0]).toBeCloseTo(300, 5);
  expect(path[0][1]).toBeCloseTo(40, 5);
});

test('a predicted path turns back after a wall', () => {
  const state = createState(labLayout());
  state[S.ballX] = state[S.spotX] = toUnits(0);
  state[S.ballY] = state[S.spotY] = toUnits(300);
  const path = predictPath(state, 0, toUnits(8));
  const ys = path.map((point) => point[1]);
  const peak = Math.max(...ys);
  expect(peak).toBeGreaterThan(310);
  expect(ys[ys.length - 1]).toBeLessThan(peak - 5);
});

test('a predicted path turns back at the figure in its way', () => {
  const state = createState(labLayout());
  state[S.ballX] = state[S.spotX] = toUnits(160);
  state[S.ballY] = state[S.spotY] = toUnits(0);
  const path = predictPath(state, toUnits(8), 0);
  const xs = path.map((point) => point[0]);
  expect(Math.max(...xs)).toBeLessThan(210);
  expect(xs[xs.length - 1]).toBeLessThan(160);
});

test('a predicted path passes a figure that is beside the line', () => {
  const state = createState(labLayout());
  state[S.ballX] = state[S.spotX] = toUnits(160);
  state[S.ballY] = state[S.spotY] = toUnits(80);
  const path = predictPath(state, toUnits(8), 0);
  expect(Math.max(...path.map((point) => point[0]))).toBeGreaterThan(400);
});

test('sliding the figure onto the line changes the predicted path', () => {
  const state = createState(labLayout());
  state[S.ballX] = state[S.spotX] = toUnits(160);
  state[S.ballY] = state[S.spotY] = toUnits(80);
  const clear = predictPath(state, toUnits(8), 0);
  expect(Math.max(...clear.map((point) => point[0]))).toBeGreaterThan(400);
  state[rodBase(LAB_ROD) + R.y] = toUnits(80);
  const blocked = predictPath(state, toUnits(8), 0);
  expect(Math.max(...blocked.map((point) => point[0]))).toBeLessThan(210);
});

test('turning the figure onto the line changes the predicted path', () => {
  const state = createState(labLayout());
  const clear = predictPath(state, toUnits(4), 0);
  expect(Math.max(...clear.map((point) => point[0]))).toBeGreaterThan(400);
  const b = rodBase(LAB_ROD);
  state[b + R.angle] = degToAngle(40);
  state[b + R.target] = degToAngle(40);
  const blocked = predictPath(state, toUnits(4), 0);
  expect(Math.max(...blocked.map((point) => point[0]))).toBeLessThan(250);
  expect(blocked[blocked.length - 1][0]).toBeLessThan(clear[clear.length - 1][0] - 20);
});

test('the two-row setup lets the ball pass a hidden figure', () => {
  const state = createState(playLayout());
  state[S.ballX] = state[S.spotX] = toUnits(-70);
  state[S.ballY] = state[S.spotY] = toUnits(0);
  state[S.ballVX] = toUnits(8);
  const input = createInput();
  for (let i = 0; i < 20; i++) step(state, input, PLAY_SCOPE);
  expect(toMm(state[S.ballX])).toBeGreaterThan(-40);
  expect(state[S.ballVX]).toBeGreaterThan(0);
});

test('a held keeper stays put more than an unheld keeper', () => {
  const peak = (held: boolean) => {
    const state = createState(playLayout());
    state[S.ballX] = state[S.spotX] = toUnits(490);
    state[S.ballY] = state[S.spotY] = toUnits(40);
    state[S.ballVY] = toUnits(-12);
    const input = createInput();
    input[ENEMY_ROD * I.size + I.hold] = held ? 1 : 0;
    let move = 0;
    for (let i = 0; i < 24; i++) {
      step(state, input, PLAY_SCOPE);
      move = Math.max(move, Math.abs(toMm(state[rodBase(ENEMY_ROD) + R.y])));
    }
    return move;
  };
  expect(peak(false)).toBeGreaterThan(peak(true) * 2);
  expect(peak(false)).toBeGreaterThan(1);
});

test('a predicted path can bounce off the keeper', () => {
  const state = createState(playLayout());
  state[S.ballX] = state[S.spotX] = toUnits(400);
  state[S.ballY] = state[S.spotY] = toUnits(0);
  const path = predictPath(state, toUnits(8), 0, true);
  const xs = path.map((point) => point[0]);
  expect(Math.max(...xs)).toBeLessThan(490);
  expect(xs[xs.length - 1]).toBeLessThan(Math.max(...xs) - 20);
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
