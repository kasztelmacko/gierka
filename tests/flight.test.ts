import { expect, test } from 'bun:test';
import {
  BALL_MAX_SPEED,
  BALL_R,
  BAR_BOTTOM,
  createInput,
  createState,
  GOAL_PAUSE_TICKS,
  GRAVITY,
  PITCH_BOUNCE,
  R,
  RAIL_TOP,
  RODS,
  rodBase,
  S,
  SCORE_POST_Y,
  SCORE_X,
  type SimState,
  step,
  STRANDED_TICKS,
  TABLE_HALF_Y,
  toMm,
  toUnits,
} from '../src/core/index.ts';
import { ballX, ballY, degToAngle, holdRod, STEPS } from './helpers.ts';

const height = (s: SimState) => toMm(s[S.ballZ]) - BALL_R;

function launch(
  [x, y, z]: readonly [number, number, number],
  [vx, vy, vz]: readonly [number, number, number],
): SimState {
  const s = createState({ ball: [x, y] });
  s[S.ballX] = toUnits(x);
  s[S.ballY] = toUnits(y);
  s[S.ballZ] = toUnits(z + BALL_R);
  s[S.ballVX] = toUnits(vx / STEPS);
  s[S.ballVY] = toUnits(vy / STEPS);
  s[S.ballVZ] = toUnits(vz / STEPS);
  return s;
}

/** Runs until the check holds, for at most two seconds. Returns whether it did. */
function until(s: SimState, check: () => boolean, input = createInput()): boolean {
  for (let i = 0; i < 480 * STEPS; i++) {
    step(s, input);
    if (check()) return true;
  }
  return false;
}

test('a thrown ball rises as high as gravity allows', () => {
  const s = launch([150, 0, 0], [0, 0, 6]);
  const up = toMm(s[S.ballVZ]);
  let top = 0;
  for (let i = 0; i < 60 * STEPS; i++) {
    step(s, createInput());
    top = Math.max(top, height(s));
  }
  expect(top / ((up * up) / (2 * GRAVITY))).toBeGreaterThan(0.94);
  expect(top / ((up * up) / (2 * GRAVITY))).toBeLessThan(1);
});

test('a dropped ball bounces lower each time and comes to rest on the pitch', () => {
  const s = launch([150, 30, 180], [0, 0, 0]);
  const tops: number[] = [];
  let last = 0;
  for (let i = 0; i < 800 * STEPS; i++) {
    step(s, createInput());
    const vz = s[S.ballVZ];
    if (last > 0 && vz <= 0 && height(s) > 0.5) tops.push(height(s));
    last = vz;
  }
  expect(tops[0] / 180).toBeCloseTo(PITCH_BOUNCE ** 2, 1);
  for (let i = 1; i < tops.length; i++) expect(tops[i]).toBeLessThan(tops[i - 1] * 0.5);
  // Gaps below 0.02 mm count as touching.
  expect(height(s)).toBeLessThan(0.02);
  expect(s[S.ballVZ]).toBe(0);
  expect(ballX(s)).toBeCloseTo(150, 3);
});

test('an upright kick keeps the ball low, and scooping one from further ahead lifts it', () => {
  const kick = (ahead: number) => {
    const s = createState({ ball: [RODS[5].x + ahead, 0], rods: { 7: 80 } });
    let top = 0;
    for (let i = 0; i < 120 * STEPS; i++) {
      step(s, holdRod(5, s[rodBase(5) + R.angle] < degToAngle(60) ? 2500 / STEPS : 0));
      top = Math.max(top, height(s));
    }
    return top;
  };
  expect(kick(23.5)).toBeLessThan(15);
  // The tapered face still presses the ball down when the leg leans a little.
  expect(kick(34)).toBeLessThan(15);
  expect(kick(46)).toBeGreaterThan(30);
});

test('a high ball flies over the wall, which is no goal, and comes back to its spot', () => {
  const s = launch([165, 0, 0], [0, 20, 12]);
  expect(until(s, () => s[S.goalTimer] > 0)).toBe(true);
  expect(ballY(s)).toBeGreaterThan(TABLE_HALF_Y);
  expect([s[S.score_team_1], s[S.score_team_2]]).toEqual([0, 0]);
  // It falls past the table to the floor of the room.
  expect(until(s, () => toMm(s[S.ballZ]) < -300)).toBe(true);
  for (let i = 0; i < GOAL_PAUSE_TICKS; i++) step(s, createInput());
  expect(s[S.goalTimer]).toBe(0);
  expect([ballX(s), ballY(s), height(s)]).toEqual([165, 0, 0]);
});

test('a ball that comes to lie on the rail is out of play', () => {
  const s = launch([150, 365, RAIL_TOP + 5], [0, 0, 0]);
  expect(until(s, () => s[S.goalTimer] > 0)).toBe(true);
  expect(s[S.tick]).toBeGreaterThan(STRANDED_TICKS);
  expect(s[S.score_team_1]).toBe(0);
});

test('a ball flying over a goal end bounces off the posts of the scoreboard', () => {
  for (const end of [1, -1]) {
    for (const side of [1, -1]) {
      const s = launch([end * (SCORE_X - 60), side * SCORE_POST_Y, RAIL_TOP + 3], [end * 10, 0, 0]);
      expect(until(s, () => s[S.ballVX] * end < 0)).toBe(true);
      expect(ballX(s) * end).toBeLessThan(SCORE_X);
    }
  }
});

test('a ball under the bar is a goal, on the bar it comes back, and over it there is none', () => {
  const shot = (z: number) => {
    const s = launch([575, 60, z], [18, 0, 0]);
    let back = false;
    for (let i = 0; i < 30 * STEPS; i++) {
      step(s, createInput());
      back ||= s[S.ballVX] < 0 && ballX(s) < 585;
    }
    return { goal: s[S.score_team_1] === 1, back };
  };
  expect(shot(30)).toEqual({ goal: true, back: false });
  expect(shot(BAR_BOTTOM - BALL_R + 4)).toEqual({ goal: false, back: true });
  expect(shot(RAIL_TOP + 20).goal).toBe(false);
});

test('a ball in the air bounces off the bar of a row and off the bodies of its figures', () => {
  // Between two figures there is only the steel bar.
  const bar = launch([185, 95, 70], [14, 0, 0]);
  expect(until(bar, () => bar[S.ballVX] < 0, holdRod(5))).toBe(true);
  expect(ballX(bar)).toBeLessThan(RODS[5].x);
  // A little above the bar, at the head of the middle figure.
  const head = launch([185, 0, 100], [14, 0, 0]);
  expect(until(head, () => head[S.ballVX] < 0, holdRod(5))).toBe(true);
  expect(ballX(head)).toBeLessThan(RODS[5].x);
});

test('a full-speed shot into the body of a free or held figure drops off it instead of flying back', () => {
  for (const input of [createInput(), holdRod(7)]) {
    for (const z of [50, 60, 70]) {
      const s = launch([430, 0, z], [BALL_MAX_SPEED * STEPS, 0, 0]);
      expect(until(s, () => s[S.ballVX] < BALL_MAX_SPEED * 32768, input)).toBe(true);
      const back = -toMm(s[S.ballVX]) / BALL_MAX_SPEED;
      expect(back).toBeLessThan(0.25);
    }
  }
});
