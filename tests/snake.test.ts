import { expect, test } from 'bun:test';
import {
  createState,
  degToAngle,
  figureGap,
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

/** Turning the rod back presses the sole down on the ball. */
const PRESS = -20;
const holdLean = (slide = 0) => holdRod(ROD, PRESS, slide);

test('the figure can touch the top of the ball from a lean', () => {
  const pose = crownPose();
  expect(pose.deg).toBeGreaterThan(35);
  expect(pose.dx).toBeGreaterThan(30);
});

test('swinging over the ball and pressing back traps it under the sole', () => {
  const s = createState({ ball: [ROD_X + 65, 0], rods: { [ROD]: 0 } });
  const angle = degToAngle(65);
  s[rodBase(ROD) + R.angle] = angle;
  s[rodBase(ROD) + R.target] = angle;
  for (let i = 0; i < 200; i++) step(s, holdRod(ROD, -40));
  expect(figureGap(s)).toBeLessThan(0.1);
  expect(speedOf(s)).toBeLessThan(0.05);
  // The ball holds the rod up, however long the mouse goes on pressing.
  expect(angleOf(s)).toBeGreaterThan(0.85);
});

test('holding the lean keeps the ball between the figure and the table', () => {
  const { s } = placeCrown();
  const startX = ballX(s);
  const startY = ballY(s);
  for (let i = 0; i < 36; i++) step(s, holdLean());
  expect(Math.hypot(ballX(s) - startX, ballY(s) - startY)).toBeLessThan(1);
  expect(figureGap(s)).toBeLessThan(0.6);
  expect(speedOf(s)).toBeLessThan(0.15);
});

test('a small slide moves the trapped ball sideways through contact', () => {
  const { s } = placeCrown();
  const startY = ballY(s);
  const slide = Math.round(0.012 * SLIDE_INPUT_ONE);
  for (let i = 0; i < 20; i++) step(s, holdLean(slide));
  const moved = ballY(s) - startY;
  const rodMoved = toMm(s[rodBase(ROD) + R.y]);
  expect(moved).toBeGreaterThan(0.4);
  // A ball rolling between the sole and the pitch covers half the way of the sole.
  expect(moved / rodMoved).toBeCloseTo(0.5, 1);
  expect(Math.abs(s[S.ballWX]) + Math.abs(s[S.ballWZ])).toBeGreaterThan(0);
  expect(figureGap(s)).toBeLessThan(1.2);
});

test('a faster slide moves the trapped ball farther than a small slide', () => {
  const travel = (slideShare: number) => {
    const { s } = placeCrown();
    const startY = ballY(s);
    const slide = Math.round(slideShare * SLIDE_INPUT_ONE);
    for (let i = 0; i < 12; i++) step(s, holdLean(slide));
    return Math.abs(ballY(s) - startY);
  };
  expect(travel(0.04)).toBeGreaterThan(travel(0.012) + 0.3);
});

test('leaning back releases the ball', () => {
  const { s } = placeCrown();
  for (let i = 0; i < 8; i++) step(s, holdLean());
  const held = figureGap(s);
  expect(held).toBeLessThan(0.6);
  for (let i = 0; i < 24; i++) step(s, holdRod(ROD, 50));
  expect(figureGap(s)).toBeGreaterThan(1.5);
});

test('a fast move from the trap shoots the ball', () => {
  const { s } = placeCrown();
  for (let i = 0; i < 6; i++) step(s, holdLean());
  const before = speedOf(s);
  // The leg swings up, over the top, and hits the ball from behind.
  for (let i = 0; i < 70; i++) step(s, holdRod(ROD, 900));
  for (let i = 0; i < 10; i++) step(s, holdRod(ROD, 0));
  expect(speedOf(s)).toBeGreaterThan(Math.max(before + 0.8, 1.2));
  expect(figureGap(s, ROD)).toBeGreaterThan(1);
});

test('an upright side hit still sends the ball away', () => {
  const s = createState({ ball: [ROD_X, 20], rods: { [ROD]: 0 } });
  for (let i = 0; i < 6; i++) step(s, holdRod(ROD, 0, Math.round(0.2 * SLIDE_INPUT_ONE)));
  for (let i = 0; i < 6; i++) step(s, holdRod(ROD));
  expect(ballY(s)).toBeGreaterThan(20);
  expect(toMm(s[S.ballVY])).toBeGreaterThan(0);
  expect(figureGap(s)).toBeGreaterThan(1);
});
