import { afterEach, expect, test } from 'bun:test';
import {
  createState,
  figureGap,
  R,
  RAD_PER_UNIT,
  resetTune,
  rodBase,
  S,
  setTune,
  SLIDE_INPUT_ONE,
  SLIDE_MAX,
  SPIN_INPUT_SHIFT,
  step,
  toMm,
  TICK_RATE,
} from '../src/core/index.ts';
import { createContact, figureContact } from '../src/core/collision.ts';
import { ballX, ballY, holdRod } from './helpers.ts';

afterEach(() => resetTune());

const speed = (s: ReturnType<typeof createState>) =>
  Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY])) * TICK_RATE;

test('a flat face stays flat and a corner follows the rounded edge', () => {
  const contact = createContact();
  figureContact(23.5, 0, 0, 1, contact);
  expect(contact.gap).toBeCloseTo(0, 5);
  expect(contact.nx).toBeCloseTo(1, 5);
  expect(contact.ny).toBeCloseTo(0, 5);
  figureContact(6, 11, 0, 1, contact);
  expect(contact.nx).toBeGreaterThan(0.6);
  expect(contact.ny).toBeGreaterThan(0.6);
  const lean = (54 * Math.PI) / 180;
  figureContact(68, 0, Math.sin(lean), Math.cos(lean), contact);
  expect(contact.nz).toBeLessThan(-0.95);
  expect(Math.abs(contact.ny)).toBeLessThan(0.05);
  figureContact(68, 11, Math.sin(lean), Math.cos(lean), contact);
  expect(contact.nz).toBeLessThan(-0.9);
  expect(contact.ny).toBeGreaterThan(0.05);
});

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
  const slow = createState({ ball: [210, 20], rods: { 5: 0 } });
  for (let i = 0; i < 4; i++) step(slow, holdRod(5, 0, Math.round(0.04 * SLIDE_INPUT_ONE)));
  expect(ballY(slow)).toBeGreaterThan(22);
  expect(toMm(slow[S.ballVY])).toBeGreaterThan(0);
  expect(toMm(slow[S.ballVY])).toBeLessThan(0.04 * SLIDE_MAX * 1.2);
  for (let i = 0; i < 8; i++) step(slow, holdRod(5, 0));
  expect(figureGap(slow)).toBeGreaterThan(1);

  const fast = createState({ ball: [210, 20], rods: { 5: 0 } });
  for (let i = 0; i < 4; i++) step(fast, holdRod(5, 0, Math.round(0.35 * SLIDE_INPUT_ONE)));
  expect(ballY(fast)).toBeGreaterThan(22);
  expect(toMm(fast[S.ballVY])).toBeGreaterThan(0);
  expect(figureGap(fast)).toBeGreaterThan(1);
});

const ballSpeed = (s: ReturnType<typeof createState>) =>
  Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY]));

/** Front-face contact speed for an upright figure, from the rod angle alone. */
const frontTurnSpeed = (spin: number) =>
  Math.abs(spin * SPIN_INPUT_SHIFT * RAD_PER_UNIT * 70.5);

test('an extremely slow rotation moves the ball gently along the body', () => {
  const s = createState({ ball: [233.5, 0], rods: { 5: 0 } });
  const start = ballX(s);
  const foot = frontTurnSpeed(20);
  for (let i = 0; i < 12; i++) step(s, holdRod(5, 20));
  expect(ballX(s)).toBeGreaterThan(start);
  expect(ballSpeed(s)).toBeLessThan(foot * 1.2);
  expect(figureGap(s)).toBeLessThan(0.25);
});

test('a higher mouse-to-ball value softens the same contact speed further', () => {
  const hit = () => {
    const s = createState({ ball: [233.5, 0], rods: { 5: 0 } });
    step(s, holdRod(5, 123));
    return ballSpeed(s);
  };
  const normal = hit();
  setTune({ mouseMm: 0.3 });
  const faster = hit();
  resetTune();
  expect(faster).toBeLessThan(normal);
});

test('a micro contact near 0.2 m/s does not launch the ball', () => {
  const s = createState({ ball: [233.5, 0], rods: { 5: 0 } });
  const foot = frontTurnSpeed(123);
  step(s, holdRod(5, 123));
  expect(foot * TICK_RATE).toBeGreaterThan(150);
  expect(foot * TICK_RATE).toBeLessThan(250);
  expect(ballSpeed(s) * TICK_RATE).toBeLessThan(80);
  expect(figureGap(s)).toBeLessThan(0.15);
});

test('a small contact near one metre per second does not bounce', () => {
  const s = createState({ ball: [233.5, 0], rods: { 5: 0 } });
  const foot = frontTurnSpeed(616);
  step(s, holdRod(5, 616));
  expect(foot * TICK_RATE).toBeGreaterThan(900);
  expect(ballSpeed(s)).toBeLessThan(foot * 1.15);
  expect(figureGap(s)).toBeLessThan(0.2);
});

test('a slight turn while touching does not launch the ball', () => {
  const s = createState({ ball: [233.5, 0], rods: { 5: 0 } });
  const foot = frontTurnSpeed(40);
  step(s, holdRod(5, 40));
  const first = ballSpeed(s);
  expect(first).toBeGreaterThan(0);
  expect(first).toBeLessThan(foot * 0.4);
  for (let i = 0; i < 6; i++) step(s, holdRod(5, 40));
  expect(ballSpeed(s)).toBeLessThan(foot * 0.6);
  expect(figureGap(s)).toBeLessThan(0.8);
});

test('a gradual rotation lets the ball roll or slide along the body', () => {
  const s = createState({ ball: [233.5, 0], rods: { 5: 0 } });
  let peakGap = 0;
  for (let i = 0; i < 20; i++) {
    step(s, holdRod(5, 30));
    peakGap = Math.max(peakGap, figureGap(s));
  }
  expect(ballX(s)).toBeGreaterThan(234);
  expect(peakGap).toBeLessThan(0.35);
  expect(ballSpeed(s)).toBeLessThan(frontTurnSpeed(30) * 1.25);
});

test('moderate and fast hits transfer more momentum than a gentle touch', () => {
  const peak = (spin: number) => {
    const s = createState({ ball: [233.5, 0], rods: { 5: 0 } });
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
  const s = createState({ ball: [233.5, 0], rods: { 5: 0 } });
  const slide = Math.round(0.3 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 3; i++) step(s, holdRod(5, 0, slide));
  expect(Math.abs(toMm(s[S.ballVX]))).toBeLessThan(0.35);
  expect(Math.abs(ballX(s) - 233.5)).toBeLessThan(1.5);
});

test('a gentle slide along the face does not kick the ball out', () => {
  const s = createState({ ball: [233.5, 0], rods: { 5: 0 } });
  const slide = Math.round(0.06 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 4; i++) step(s, holdRod(5, 0, slide));
  expect(Math.abs(toMm(s[S.ballVX]))).toBeLessThan(0.25);
  expect(Math.abs(ballX(s) - 233.5)).toBeLessThan(1.2);
  expect(ballY(s)).toBeGreaterThan(1);
  expect(figureGap(s)).toBeLessThan(0.4);
});

test('friction from a turning contact can move the ball along the body', () => {
  const s = createState({ ball: [233.5, 0], rods: { 5: 0 } });
  const slide = Math.round(0.08 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 4; i++) step(s, holdRod(5, 40, slide));
  expect(Math.abs(toMm(s[S.ballVY]))).toBeGreaterThan(0.01);
  expect(Math.abs(toMm(s[S.ballVX]))).toBeLessThan(frontTurnSpeed(40) * 0.6);
});

test('slow side contact stays interactive without a hard repulsion', () => {
  const s = createState({ ball: [210, 28.6], rods: { 5: 0 } });
  const slide = Math.round(0.02 * SLIDE_INPUT_ONE);
  const slideSpeed = 0.02 * SLIDE_MAX;
  step(s, holdRod(5, 0, slide));
  expect(toMm(s[S.ballVY])).toBeGreaterThan(0);
  expect(toMm(s[S.ballVY])).toBeLessThan(slideSpeed);
  for (let i = 0; i < 6; i++) step(s, holdRod(5, 0, slide));
  expect(ballY(s)).toBeGreaterThan(28.6);
  expect(figureGap(s)).toBeLessThan(0.8);
});

test('stopping while touching does not keep or drag the ball', () => {
  const s = createState({ ball: [233.5, 0], rods: { 5: 0 } });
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

const faceBall = () => createState({ ball: [233.5, 0], rods: { 5: 0 } });
const rodVy = (s: ReturnType<typeof createState>) => toMm(s[rodBase(5) + R.vy]);
const ballVy = (s: ReturnType<typeof createState>) => toMm(s[S.ballVY]);

test('a ball resting against a still figure stays in contact', () => {
  const s = faceBall();
  for (let i = 0; i < 12; i++) step(s, holdRod(5));
  expect(figureGap(s)).toBeLessThan(0.05);
  expect(Math.abs(ballY(s))).toBeLessThan(0.2);
  expect(Math.abs(ballVy(s))).toBeLessThan(0.02);
});

test('a slow sideways slide carries a resting ball along the face', () => {
  const s = faceBall();
  const slide = Math.round(0.05 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 16; i++) step(s, holdRod(5, 0, slide));
  expect(ballY(s)).toBeGreaterThan(4);
  expect(ballVy(s)).toBeGreaterThan(rodVy(s) * 0.7);
  expect(figureGap(s)).toBeLessThan(0.4);
});

test('a moderate sideways slide keeps the ball against the face', () => {
  const s = faceBall();
  const slide = Math.round(0.1 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 12; i++) step(s, holdRod(5, 0, slide));
  expect(ballVy(s)).toBeGreaterThan(rodVy(s) * 0.55);
  expect(figureGap(s)).toBeLessThan(0.8);
});

test('matched face speeds keep the ball with the figure', () => {
  const s = faceBall();
  const slide = Math.round(0.08 * SLIDE_INPUT_ONE);
  const speed = 0.08 * SLIDE_MAX;
  s[S.ballVY] = Math.round(speed * 65536);
  for (let i = 0; i < 14; i++) step(s, holdRod(5, 0, slide));
  expect(Math.abs(ballVy(s) - rodVy(s))).toBeLessThan(0.15);
  expect(figureGap(s)).toBeLessThan(0.4);
});

test('a gradual sideways acceleration lets the ball follow the face', () => {
  const s = faceBall();
  for (let i = 1; i <= 18; i++) {
    step(s, holdRod(5, 0, Math.round((i / 18) * 0.1 * SLIDE_INPUT_ONE)));
  }
  expect(ballVy(s)).toBeGreaterThan(rodVy(s) * 0.6);
  expect(figureGap(s)).toBeLessThan(0.8);
});

test('a sudden sideways start can slip the ball off the face', () => {
  const s = faceBall();
  const slide = Math.round(0.4 * SLIDE_INPUT_ONE);
  step(s, holdRod(5, 0, slide));
  expect(figureGap(s)).toBeGreaterThan(1);
  expect(ballVy(s)).toBeLessThan(0.4 * SLIDE_MAX * 0.5);
});

test('a sharp sideways reverse can slip the ball off the face', () => {
  const s = faceBall();
  const slide = Math.round(0.06 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 12; i++) step(s, holdRod(5, 0, slide));
  const carried = ballVy(s);
  expect(carried).toBeGreaterThan(0.2);
  const reverse = Math.round(0.28 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 6; i++) step(s, holdRod(5, 0, -reverse));
  expect(figureGap(s)).toBeGreaterThan(1);
  expect(ballVy(s)).toBeGreaterThan(-carried);
});

test('sliding the figure off the ball breaks contact', () => {
  const s = faceBall();
  const slide = SLIDE_INPUT_ONE;
  for (let i = 0; i < 10; i++) step(s, holdRod(5, 0, slide));
  expect(figureGap(s)).toBeGreaterThan(2);
  expect(Math.abs(ballVy(s))).toBeLessThan(SLIDE_MAX * 0.2);
  expect(Math.abs(ballY(s))).toBeLessThan(40);
});
