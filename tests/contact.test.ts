import { expect, test } from 'bun:test';
import {
  createState,
  FOOT_EDGE,
  FOOT_HALF_THICKNESS,
  FOOT_SHOULDER,
  R,
  RAD_PER_UNIT,
  rodBase,
  S,
  SLIDE_INPUT_ONE,
  SLIDE_MAX,
  SPIN_INPUT_SHIFT,
  step,
  toMm,
  TICK_RATE,
  TOE_HALF_THICKNESS,
} from '../src/core/index.ts';
import { angleToTravel } from '../src/client/input/foot-travel.ts';
import { createContact, PART_COUNT, partContact } from '../src/core/collision.ts';
import { ballX, ballY, figureGap, holdRod, legContact, random, STEPS } from './helpers.ts';

const speed = (s: ReturnType<typeof createState>) =>
  Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY])) * TICK_RATE;

test('the tapered face looks slightly down and a corner follows the rounded edge', () => {
  const contact = createContact();
  legContact(23.5, 0, 0, 1, contact);
  const slope = (FOOT_HALF_THICKNESS - TOE_HALF_THICKNESS) / (FOOT_SHOULDER - FOOT_EDGE);
  expect(Math.abs(contact.gap)).toBeLessThan(0.2);
  expect(-contact.nz / contact.nx).toBeCloseTo(slope, 5);
  expect(contact.ny).toBeCloseTo(0, 5);
  legContact(6, 11, 0, 1, contact);
  expect(contact.nx).toBeGreaterThan(0.6);
  expect(contact.ny).toBeGreaterThan(0.6);
  const lean = (54 * Math.PI) / 180;
  legContact(59, 0, Math.sin(lean), Math.cos(lean), contact);
  expect(contact.nz).toBeLessThan(-0.95);
  expect(Math.abs(contact.ny)).toBeLessThan(0.05);
  legContact(59, 11, Math.sin(lean), Math.cos(lean), contact);
  expect(contact.nz).toBeLessThan(-0.9);
  expect(contact.ny).toBeGreaterThan(0.05);
});

test('the gap to a figure grows along the contact normal, all around it', () => {
  const next = random(11);
  const [here, there] = [createContact(), createContact()];
  let checked = 0;
  for (let i = 0; i < 4000; i++) {
    const part = i % PART_COUNT;
    const a = next() * 2 * Math.PI;
    const [x, y, z] = [next() * 240 - 120, next() * 80 - 40, next() * 240 - 120];
    partContact(part, x, y, z, Math.sin(a), Math.cos(a), here);
    if (here.gap < -10) continue;
    checked++;
    const h = 1e-3;
    partContact(part, x + h * here.nx, y + h * here.ny, z + h * here.nz, Math.sin(a), Math.cos(a), there);
    expect(there.gap - here.gap).toBeCloseTo(h, 7);
    // Turning the figure closes the gap at the speed of the touching point.
    partContact(part, x, y, z, Math.sin(a + 1e-6), Math.cos(a + 1e-6), there);
    const closing = here.spinX * here.nx + here.spinZ * here.nz;
    expect((here.gap - there.gap) / 1e-6).toBeCloseTo(closing, 1);
  }
  expect(checked).toBeGreaterThan(3000);
});

test('a front swing sends a still ball away from the figure', () => {
  const s = createState({ ball: [252, 0], rods: { 5: 0 } });
  for (let i = 0; i < 20; i++) step(s, holdRod(5, 900));
  expect(ballX(s)).toBeGreaterThan(265);
  expect(toMm(s[S.ballVX])).toBeGreaterThan(0);
});

test('a side slide gives a still ball a sideways impulse', () => {
  const s = createState({ ball: [225, 20], rods: { 5: 0 } });
  for (let i = 0; i < 6; i++) step(s, holdRod(5, 0, Math.round(0.2 * SLIDE_INPUT_ONE)));
  expect(ballY(s)).toBeGreaterThan(20);
  expect(toMm(s[S.ballVY])).toBeGreaterThan(0);
  for (let i = 0; i < 6; i++) step(s, holdRod(5));
  expect(figureGap(s)).toBeGreaterThan(1);
});

test('an angled contact deflects the ball along the contact', () => {
  const s = createState({ ball: [243, 16], rods: { 5: 0 } });
  for (let i = 0; i < 12; i++) step(s, holdRod(5, 0, Math.round(0.25 * SLIDE_INPUT_ONE)));
  expect(Math.abs(toMm(s[S.ballVY]))).toBeGreaterThan(0.2);
  expect(speed(s)).toBeGreaterThan(50);
});

test('a moving ball deflects off a still figure', () => {
  const s = createState({ ball: [185, 0], rods: { 5: 0 } });
  s[S.ballVX] = Math.round(8 * 65536);
  const startVx = toMm(s[S.ballVX]);
  for (let i = 0; i < 20; i++) step(s, holdRod(5));
  expect(toMm(s[S.ballVX])).toBeLessThan(startVx);
  expect(ballX(s)).toBeLessThan(225);
});

test('a pushing figure moves the ball at its own speed and cannot pull it back', () => {
  const s = createState({ ball: [225, 28.55], rods: { 5: 0 } });
  const slide = Math.round(0.03 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 6; i++) step(s, holdRod(5, 0, slide));
  expect(toMm(s[S.ballVY]) / toMm(s[rodBase(5) + R.vy])).toBeCloseTo(1, 1);
  const y = ballY(s);
  for (let i = 0; i < 6 * STEPS; i++) step(s, holdRod(5, 0, -slide));
  expect(ballY(s)).toBeGreaterThan(y);
  expect(figureGap(s)).toBeGreaterThan(10);
});

test('the ball keeps its own motion after the figure moves away', () => {
  const s = createState({ ball: [252, 0], rods: { 5: 0 } });
  for (let i = 0; i < 12; i++) step(s, holdRod(5, 1200));
  const vx = toMm(s[S.ballVX]);
  const x = ballX(s);
  expect(vx).toBeGreaterThan(0);
  for (let i = 0; i < 6; i++) step(s, holdRod(5, 0));
  expect(ballX(s)).toBeGreaterThan(x);
  expect(toMm(s[S.ballVX])).toBeGreaterThan(0);
});

test('slow and fast side hits both send the ball away', () => {
  const slow = createState({ ball: [225, 20], rods: { 5: 0 } });
  for (let i = 0; i < 4; i++) step(slow, holdRod(5, 0, Math.round(0.04 * SLIDE_INPUT_ONE)));
  expect(ballY(slow)).toBeGreaterThan(22);
  expect(toMm(slow[S.ballVY])).toBeGreaterThan(0);
  expect(toMm(slow[S.ballVY])).toBeLessThan(0.04 * SLIDE_MAX * 1.2);
  for (let i = 0; i < 8; i++) step(slow, holdRod(5, 0));
  expect(figureGap(slow)).toBeGreaterThan(1);

  const fast = createState({ ball: [225, 20], rods: { 5: 0 } });
  for (let i = 0; i < 12; i++) step(fast, holdRod(5, 0, Math.round(0.35 * SLIDE_INPUT_ONE)));
  expect(ballY(fast)).toBeGreaterThan(22);
  expect(toMm(fast[S.ballVY])).toBeGreaterThan(0);
  for (let i = 0; i < 16; i++) step(fast, holdRod(5, 0));
  expect(figureGap(fast)).toBeGreaterThan(1);
});

const ballSpeed = (s: ReturnType<typeof createState>) =>
  Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY]));

/** Front-face contact speed for an upright figure, from the rod angle alone. */
const frontTurnSpeed = (spin: number) =>
  Math.abs(angleToTravel(spin * SPIN_INPUT_SHIFT * RAD_PER_UNIT));

test('an extremely slow rotation moves the ball gently along the body', () => {
  const s = createState({ ball: [248.5, 0], rods: { 5: 0 } });
  const start = ballX(s);
  const foot = frontTurnSpeed(20);
  for (let i = 0; i < 12; i++) step(s, holdRod(5, 20));
  expect(ballX(s)).toBeGreaterThan(start);
  expect(ballSpeed(s)).toBeLessThan(foot * 1.2);
  expect(figureGap(s)).toBeLessThan(0.25);
});

test('a touching foot passes on its own speed, however small', () => {
  for (const spin of [10, 40, 123, 400]) {
    const s = createState({ ball: [248.5, 0], rods: { 5: 0 } });
    // The first tick also has to set the ball rolling, which takes some of its speed.
    for (let i = 0; i < 4; i++) step(s, holdRod(5, spin));
    expect(ballSpeed(s) / frontTurnSpeed(spin)).toBeGreaterThan(0.9);
    expect(ballSpeed(s) / frontTurnSpeed(spin)).toBeLessThan(1.15);
    expect(figureGap(s)).toBeLessThan(0.1);
  }
});

test('a small contact near one metre per second does not bounce', () => {
  const s = createState({ ball: [248.5, 0], rods: { 5: 0 } });
  const foot = frontTurnSpeed(740);
  step(s, holdRod(5, 740));
  expect(foot * TICK_RATE).toBeGreaterThan(900);
  expect(ballSpeed(s)).toBeLessThan(foot * 1.15);
  expect(figureGap(s)).toBeLessThan(0.2);
});

test('a gradual rotation lets the ball roll or slide along the body', () => {
  const s = createState({ ball: [248.5, 0], rods: { 5: 0 } });
  let peakGap = 0;
  for (let i = 0; i < 20; i++) {
    step(s, holdRod(5, 30));
    peakGap = Math.max(peakGap, figureGap(s));
  }
  expect(ballX(s)).toBeGreaterThan(249);
  expect(peakGap).toBeLessThan(0.35);
  expect(ballSpeed(s)).toBeLessThan(frontTurnSpeed(30) * 1.25);
});

test('moderate and fast hits transfer more momentum than a gentle touch', () => {
  const peak = (spin: number) => {
    const s = createState({ ball: [248.5, 0], rods: { 5: 0 } });
    let fastest = 0;
    for (let i = 0; i < 10; i++) {
      step(s, holdRod(5, spin));
      fastest = Math.max(fastest, ballSpeed(s));
    }
    return fastest;
  };
  const gentle = peak(40);
  const moderate = peak(400);
  const fast = peak(1800);
  expect(moderate).toBeGreaterThan(gentle * 3);
  expect(fast).toBeGreaterThan(moderate * 2);
});

test('a fast tangential slide does not turn into an outward kick', () => {
  const s = createState({ ball: [248.5, 0], rods: { 5: 0 } });
  const slide = Math.round(0.3 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 3; i++) step(s, holdRod(5, 0, slide));
  expect(Math.abs(toMm(s[S.ballVX]))).toBeLessThan(0.35);
  expect(Math.abs(ballX(s) - 248.5)).toBeLessThan(1.5);
});

test('a gentle slide along the face does not kick the ball out or carry it', () => {
  const s = createState({ ball: [248.5, 0], rods: { 5: 0 } });
  const slide = Math.round(0.06 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 4; i++) step(s, holdRod(5, 0, slide));
  expect(Math.abs(toMm(s[S.ballVX]))).toBeLessThan(0.25);
  expect(Math.abs(ballX(s) - 248.5)).toBeLessThan(1.2);
  expect(Math.abs(ballY(s))).toBeLessThan(1);
});

test('friction from a turning contact can move the ball along the body', () => {
  const s = createState({ ball: [248.5, 0], rods: { 5: 0 } });
  const slide = Math.round(0.08 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 4; i++) step(s, holdRod(5, 40, slide));
  expect(Math.abs(toMm(s[S.ballVY]))).toBeGreaterThan(0.01);
  expect(Math.abs(toMm(s[S.ballVX]))).toBeLessThan(frontTurnSpeed(40) * 1.1);
});

test('slow side contact stays interactive without a hard repulsion', () => {
  const s = createState({ ball: [225, 28.6], rods: { 5: 0 } });
  const slide = Math.round(0.02 * SLIDE_INPUT_ONE);
  const slideSpeed = 0.02 * SLIDE_MAX;
  step(s, holdRod(5, 0, slide));
  expect(toMm(s[S.ballVY])).toBeGreaterThan(0);
  expect(toMm(s[S.ballVY])).toBeLessThan(slideSpeed * 1.001);
  for (let i = 0; i < 6; i++) step(s, holdRod(5, 0, slide));
  expect(ballY(s)).toBeGreaterThan(28.6);
  expect(figureGap(s)).toBeLessThan(0.8);
});

test('stopping while touching does not keep or drag the ball', () => {
  const s = createState({ ball: [248.5, 0], rods: { 5: 0 } });
  for (let i = 0; i < 8; i++) step(s, holdRod(5, 40));
  const x = ballX(s);
  const vx = toMm(s[S.ballVX]);
  expect(vx).toBeGreaterThan(0);
  for (let i = 0; i < 8; i++) step(s, holdRod(5, 0));
  expect(ballX(s)).toBeGreaterThan(x);
  expect(toMm(s[S.ballVX])).toBeGreaterThan(0);
  const held = ballX(s);
  for (let i = 0; i < 8; i++) step(s, holdRod(5, -80));
  expect(ballX(s)).toBeGreaterThan(held - 0.4);
});
