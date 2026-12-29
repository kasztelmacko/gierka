import { expect, test } from 'bun:test';
import {
  BALL_ARM,
  createState,
  R,
  RAD_PER_UNIT,
  rodBase,
  RODS,
  S,
  SLIDE_INPUT_ONE,
  step,
  TICK_RATE,
  toMm,
  TURN,
} from '../src/core/index.ts';
import { createContact } from '../src/core/collision.ts';
import { ballSpeed, ballX, ballY, degToAngle, figureGap, holdRod, legContact } from './helpers.ts';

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
      legContact(dx, 0, sinA, cosA, contact);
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

/** Turns a leg that leans over a ball back upright and on, at this speed of the hand in mm/s. */
function flickOver(way: number, under: number, speed: number) {
  const s = createState({ ball: [RODS[5].x - way * under, 0], rods: { 5: 0 } });
  s[rodBase(5) + R.angle] = s[rodBase(5) + R.target] = way * degToAngle(-65);
  const x = ballX(s);
  const spin = Math.round(((speed / TICK_RATE / BALL_ARM) * 65536) / (2 * Math.PI));
  let fastest = 0;
  let moved = 0;
  for (let i = 0; i < 0.5 * TICK_RATE; i++) {
    step(s, holdRod(5, i * spin < 65536 / 4 ? way * spin : 0));
    fastest = Math.max(fastest, ballSpeed(s) * TICK_RATE);
    // Measured on the way, as the ball may bounce back off another row.
    moved = Math.max(moved, Math.abs(ballX(s) - x));
  }
  const turned = (way * s[rodBase(5) + R.angle] * 360) / TURN;
  return { moved, turned, fastest };
}

test('a hard flick gets past a ball under the foot and shoots it out, a gentle one is held', () => {
  for (const way of [1, -1]) {
    for (const under of [35, 45, 50, 55, 60, 65]) {
      const gentle = flickOver(way, under, 300);
      expect(gentle.turned).toBeLessThan(-45);
      expect(gentle.moved).toBeLessThan(1);
      for (const speed of [1000, 2000, 5000]) {
        const hard = flickOver(way, under, speed);
        expect(hard.turned).toBeGreaterThan(15);
        expect(hard.moved).toBeGreaterThan(15);
        // A leaning foot that strikes a free ball also gives it up to about 1.5 times the speed.
        expect(hard.fastest).toBeLessThan(speed * 1.6);
      }
    }
  }
});

test('an upright side hit still sends the ball away', () => {
  const s = createState({ ball: [ROD_X, 20], rods: { [ROD]: 0 } });
  for (let i = 0; i < 6; i++) step(s, holdRod(ROD, 0, Math.round(0.2 * SLIDE_INPUT_ONE)));
  for (let i = 0; i < 6; i++) step(s, holdRod(ROD));
  expect(ballY(s)).toBeGreaterThan(20);
  expect(toMm(s[S.ballVY])).toBeGreaterThan(0);
  expect(figureGap(s)).toBeGreaterThan(1);
});
