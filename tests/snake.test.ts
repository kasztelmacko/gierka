import { expect, test } from 'bun:test';
import {
  createInput,
  createState,
  degToAngle,
  figureGap,
  I,
  R,
  RAD_PER_UNIT,
  rodBase,
  RODS,
  S,
  SLIDE_INPUT_ONE,
  step,
  toMm,
} from '../src/core/index.ts';
import { figureContact, createContact } from '../src/core/collision.ts';
import { ballX, ballY, holdRod } from './helpers.ts';

const ROD = 5;
const ROD_X = RODS[ROD].x;

const angleOf = (s: ReturnType<typeof createState>) => s[rodBase(ROD) + R.angle] * RAD_PER_UNIT;
const speedOf = (s: ReturnType<typeof createState>) =>
  Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY]));

/** A lean and ball place where the figure already touches the top of the ball. */
function crownPose(): { deg: number; dx: number } {
  const contact = createContact();
  let best: { deg: number; dx: number; gap: number } | null = null;
  for (let deg = 40; deg <= 62; deg += 0.5) {
    const angle = (deg * Math.PI) / 180;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    for (let dx = 40; dx <= 80; dx += 0.25) {
      figureContact(dx, 0, sinA, cosA, contact);
      if (contact.nz > -0.9 || Math.abs(contact.gap) > 0.35) continue;
      if (!best || Math.abs(contact.gap) < Math.abs(best.gap)) best = { deg, dx, gap: contact.gap };
    }
  }
  if (!best) throw new Error('no crown contact');
  return best;
}

function placeCrown() {
  const pose = crownPose();
  const s = createState({ ball: [ROD_X + pose.dx, 0], rods: { [ROD]: 0 } });
  const angle = degToAngle(pose.deg);
  s[rodBase(ROD) + R.angle] = angle;
  s[rodBase(ROD) + R.target] = angle;
  return { s, pose };
}

function holdLean(s: ReturnType<typeof createState>, slide = 0) {
  const input = holdRod(ROD, 0, slide);
  input[ROD * I.size + I.hold] = 1;
  s[rodBase(ROD) + R.target] = s[rodBase(ROD) + R.angle];
  return input;
}

test('the figure can touch the top of the ball from a lean', () => {
  const pose = crownPose();
  expect(pose.deg).toBeGreaterThan(35);
  expect(pose.dx).toBeGreaterThan(30);
});

test('a slow lean can bring the ball under the figure', () => {
  const s = createState({ ball: [ROD_X + 36, 0], rods: { [ROD]: 0 } });
  const input = createInput();
  input[ROD * I.size + I.hold] = 1;
  input[ROD * I.size + I.spin] = 18;
  let under = false;
  for (let i = 0; i < 700; i++) {
    step(s, input);
    const contact = createContact();
    const angle = angleOf(s);
    figureContact(ballX(s) - ROD_X, ballY(s), Math.sin(angle), Math.cos(angle), contact);
    if (angle > 0.7 && contact.nz < -0.89 && contact.gap < 0.4 && speedOf(s) < 0.4) under = true;
  }
  expect(under).toBe(true);
  expect(Math.abs(ballX(s) - ROD_X)).toBeLessThan(90);
  const held = figureGap(s);
  for (let i = 0; i < 24; i++) step(s, holdLean(s));
  expect(figureGap(s)).toBeLessThan(1);
  expect(held).toBeLessThan(1);
  const startY = ballY(s);
  const slide = Math.round(0.012 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 20; i++) step(s, holdLean(s, slide));
  expect(ballY(s) - startY).toBeGreaterThan(0.4);
  expect(figureGap(s)).toBeLessThan(1.2);
});

test('holding the lean keeps the ball between the figure and the table', () => {
  const { s } = placeCrown();
  const startX = ballX(s);
  const startY = ballY(s);
  for (let i = 0; i < 36; i++) step(s, holdLean(s));
  expect(Math.hypot(ballX(s) - startX, ballY(s) - startY)).toBeLessThan(1);
  expect(figureGap(s)).toBeLessThan(0.6);
  expect(speedOf(s)).toBeLessThan(0.15);
});

test('a small slide moves the trapped ball sideways through contact', () => {
  const { s } = placeCrown();
  const startY = ballY(s);
  const slide = Math.round(0.012 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 20; i++) step(s, holdLean(s, slide));
  const moved = ballY(s) - startY;
  const rodMoved = toMm(s[rodBase(ROD) + R.y]);
  expect(moved).toBeGreaterThan(0.4);
  expect(moved).toBeLessThan(rodMoved + 0.4);
  expect(Math.abs(s[S.ballWX]) + Math.abs(s[S.ballWZ])).toBeGreaterThan(0);
  expect(figureGap(s)).toBeLessThan(1.2);
});

test('a faster slide moves the trapped ball farther than a small slide', () => {
  const travel = (slideShare: number) => {
    const { s } = placeCrown();
    const startY = ballY(s);
    const slide = Math.round(slideShare * SLIDE_INPUT_ONE);
    for (let i = 0; i < 12; i++) step(s, holdLean(s, slide));
    return Math.abs(ballY(s) - startY);
  };
  expect(travel(0.04)).toBeGreaterThan(travel(0.012) + 0.3);
});

test('leaning back releases the ball', () => {
  const { s } = placeCrown();
  for (let i = 0; i < 8; i++) step(s, holdLean(s));
  const held = figureGap(s);
  expect(held).toBeLessThan(0.6);
  for (let i = 0; i < 24; i++) step(s, holdRod(ROD, 50));
  expect(figureGap(s)).toBeGreaterThan(1.5);
});

test('a fast move from the trap shoots the ball', () => {
  const { s } = placeCrown();
  for (let i = 0; i < 6; i++) step(s, holdLean(s));
  const before = speedOf(s);
  for (let i = 0; i < 10; i++) step(s, holdRod(ROD, -900));
  for (let i = 0; i < 10; i++) step(s, holdRod(ROD, 0));
  expect(speedOf(s)).toBeGreaterThan(Math.max(before + 0.8, 1.2));
  expect(figureGap(s, { rod: ROD })).toBeGreaterThan(1);
});

test('an upright side hit still sends the ball away', () => {
  const s = createState({ ball: [ROD_X, 20], rods: { [ROD]: 0 } });
  for (let i = 0; i < 6; i++) step(s, holdRod(ROD, 0, Math.round(0.2 * SLIDE_INPUT_ONE)));
  expect(ballY(s)).toBeGreaterThan(20);
  expect(toMm(s[S.ballVY])).toBeGreaterThan(0);
  expect(figureGap(s)).toBeGreaterThan(1);
});
