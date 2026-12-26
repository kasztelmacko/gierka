import { expect, test } from 'bun:test';
import {
  createInput,
  createState,
  figureGap,
  R,
  rodBase,
  S,
  step,
  toMm,
  toUnits,
} from '../src/core/index.ts';
import { holdRod } from './helpers.ts';

const ROD = 5;
const LOW = toUnits(2);
const HIGH = toUnits(18);

function rodY(s: ReturnType<typeof createState>): number {
  return toMm(s[rodBase(ROD) + R.y]);
}

function rodSpin(s: ReturnType<typeof createState>): number {
  return s[rodBase(ROD) + R.spin];
}

/** Ball just in front of the middle attack figure, rolling into it. */
function incoming(speed: number, y = 0) {
  const s = createState({ ball: [250, y], rods: { [ROD]: 0 } });
  s[S.ballVX] = -speed;
  return s;
}

function play(s: ReturnType<typeof createState>, held: boolean, ticks: number): void {
  const input = held ? holdRod(ROD) : createInput();
  for (let i = 0; i < ticks; i++) step(s, input);
}

function peakMove(held: boolean, speed: number, y = 0, ticks = 20): number {
  const s = incoming(speed, y);
  let peak = 0;
  const input = held ? holdRod(ROD) : createInput();
  for (let i = 0; i < ticks; i++) {
    step(s, input);
    peak = Math.max(peak, Math.abs(rodY(s)) + Math.abs(s[rodBase(ROD) + R.angle]) / 4000);
  }
  return peak;
}

test('a slow ball hitting a held row barely moves the row', () => {
  const s = incoming(LOW);
  play(s, true, 20);
  expect(Math.abs(rodY(s))).toBeLessThan(1.5);
  expect(Math.abs(rodSpin(s))).toBeLessThan(2000);
  expect(toMm(s[S.ballVX])).toBeGreaterThan(-2);
});

test('a fast ball hitting a held row does not move it, unlike a free row', () => {
  const heldMove = peakMove(true, HIGH);
  const freeMove = peakMove(false, HIGH);
  expect(heldMove).toBe(0);
  expect(freeMove).toBeGreaterThan(0.2);
});

test('a slow ball hitting a free row moves the row and slows the ball', () => {
  const s = incoming(LOW);
  let peak = 0;
  for (let i = 0; i < 24; i++) {
    step(s, createInput());
    peak = Math.max(peak, Math.abs(rodSpin(s)) + Math.abs(s[rodBase(ROD) + R.angle]));
  }
  expect(peak).toBeGreaterThan(0);
  expect(Math.abs(toMm(s[S.ballVX]))).toBeLessThan(2);
});

test('a fast ball hitting a free row moves it more than a slow ball', () => {
  expect(peakMove(false, HIGH)).toBeGreaterThan(peakMove(false, LOW));
});

test('a side hit on a free figure turns the shared row', () => {
  expect(peakMove(false, HIGH, 8)).toBeGreaterThan(0.2);
});

test('a hit along the rod slides a free row', () => {
  const s = createState({ ball: [210, 22], rods: { [ROD]: 0 } });
  s[S.ballVY] = -toUnits(12);
  let lowest = 0;
  for (let i = 0; i < 16; i++) {
    step(s, createInput());
    lowest = Math.min(lowest, rodY(s));
  }
  expect(lowest).toBeLessThan(-0.4);
});

test('hitting one figure moves the whole row', () => {
  const s = createState({ ball: [250, 0], rods: { [ROD]: 0 } });
  s[S.ballVX] = -HIGH;
  let moved = false;
  for (let i = 0; i < 12; i++) {
    step(s, createInput());
    if (s[rodBase(ROD) + R.angle] !== 0) moved = true;
  }
  expect(moved).toBe(true);
  expect(figureGap(s)).toBeGreaterThan(-0.2);
});

test('releasing a moving row keeps its momentum', () => {
  const s = createState({ ball: [0, 300], rods: { [ROD]: 0 } });
  for (let i = 0; i < 6; i++) step(s, holdRod(ROD, 4000, 2000));
  const spin = rodSpin(s);
  const vy = s[rodBase(ROD) + R.vy];
  step(s, createInput());
  expect(Math.abs(rodSpin(s))).toBeGreaterThan(Math.abs(spin) * 0.5);
  expect(Math.abs(s[rodBase(ROD) + R.vy])).toBeGreaterThan(Math.abs(vy) * 0.5);
});

test('grabbing a moving row stops it where it is', () => {
  const s = createState({ ball: [0, 300], rods: { [ROD]: 0 } });
  for (let i = 0; i < 6; i++) step(s, holdRod(ROD, 4000));
  step(s, createInput());
  const angle = s[rodBase(ROD) + R.angle];
  for (let i = 0; i < 8; i++) step(s, holdRod(ROD));
  expect(s[rodBase(ROD) + R.angle]).toBe(angle);
  expect(rodSpin(s)).toBe(0);
});

test('a free row does not shake after a slow hit', () => {
  const s = incoming(LOW);
  const spins: number[] = [];
  for (let i = 0; i < 24; i++) {
    step(s, createInput());
    spins.push(rodSpin(s));
  }
  const moving = spins.filter((spin) => spin !== 0);
  expect(moving.length).toBeGreaterThan(4);
  for (let i = 1; i < moving.length; i++) {
    expect(Math.sign(moving[i])).toBe(Math.sign(moving[0]));
  }
});

test('a free row takes momentum from a fast hit', () => {
  const s = incoming(HIGH);
  let spin = 0;
  for (let i = 0; i < 8; i++) {
    step(s, createInput());
    spin = Math.max(spin, Math.abs(rodSpin(s)));
  }
  expect(spin).toBeGreaterThan(10000);
  // The row gives way, so the ball comes back slower than off a held one.
  const held = incoming(HIGH);
  for (let i = 0; i < 8; i++) step(held, holdRod(ROD));
  expect(toMm(s[S.ballVX])).toBeGreaterThan(0);
  expect(toMm(s[S.ballVX])).toBeLessThan(toMm(held[S.ballVX]) * 0.6);
});

test('a held row stays stiller than a free row hit by the same ball', () => {
  expect(peakMove(false, HIGH)).toBeGreaterThan(peakMove(true, HIGH) * 2);
});

test('a spinning fast ball keeps some of its spin after a free hit', () => {
  const s = incoming(HIGH);
  s[S.ballWY] = Math.round((-toMm(HIGH) / 17.5) * 65536);
  const spinBefore = s[S.ballWY];
  for (let i = 0; i < 8; i++) step(s, createInput());
  expect(Math.abs(rodSpin(s))).toBeGreaterThan(10000);
  expect(s[S.ballWY]).not.toBe(0);
  expect(Math.abs(s[S.ballWY])).toBeGreaterThan(Math.abs(spinBefore) * 0.2);
});

test('an edge hit can turn the ball and change its spin', () => {
  const s = createState({ ball: [250, 22], rods: { [ROD]: 0 } });
  s[S.ballVX] = -HIGH;
  for (let i = 0; i < 8; i++) step(s, createInput());
  expect(Math.abs(toMm(s[S.ballVY]))).toBeGreaterThan(0.2);
  expect(s[S.ballWX] !== 0 || s[S.ballWY] !== 0 || s[S.ballWZ] !== 0).toBe(true);
  expect(figureGap(s)).toBeGreaterThan(-0.5);
});

test('a moving free row changes the hit differently from a still row', () => {
  const still = incoming(HIGH);
  const moving = incoming(HIGH);
  moving[rodBase(ROD) + R.spin] = -20000;
  for (let i = 0; i < 8; i++) {
    step(still, createInput());
    step(moving, createInput());
  }
  expect(toMm(moving[S.ballVX])).not.toBe(toMm(still[S.ballVX]));
});

test('a fast ball does not tunnel through a free figure', () => {
  const s = incoming(toUnits(40));
  let crossed = false;
  for (let i = 0; i < 30; i++) {
    step(s, createInput());
    if (figureGap(s) < -1) crossed = true;
  }
  expect(crossed).toBe(false);
  expect(figureGap(s)).toBeGreaterThan(-0.5);
});
