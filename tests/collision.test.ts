import { describe, expect, test } from 'bun:test';
import {
  BALL_MAX_SPEED,
  BALL_ARM,
  BALL_R,
  createInput,
  createState,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  GOAL_PAUSE_TICKS,
  MAX_SCORE,
  I,
  HAND_ACCEL,
  LEG_LENGTH,
  RAD_PER_UNIT,
  R,
  ROOM_FLOOR,
  RODS,
  rodBase,
  S,
  SLIDE_INPUT_ONE,
  SLIDE_MAX,
  SPIN_INPUT_SHIFT,
  step,
  type SimState,
  TABLE_BOTTOM,
  TABLE_HALF_X,
  TABLE_HALF_Y,
  TICK_RATE,
  toMm,
  toUnits,
  FOOT_EDGE,
  FOOT_HALF_THICKNESS,
  FOOT_SHOULDER,
  HEAD_HEIGHT,
  HEAD_R,
  STRANDED_TICKS,
  TOE_HALF_THICKNESS,
  TORSO_BOTTOM,
  TORSO_HALF_THICKNESS,
  ARENAS,
} from '../src/core/index.ts';
import { createContact, solidContact } from '../src/core/collision.ts';
import {
  ballSpeed,
  ballX,
  ballY,
  degToAngle,
  figureGap,
  holdRod,
  PRACTICE_LAYOUTS,
  random,
  STEPS,
  wildInputs,
} from './helpers.ts';

function shoot(s: SimState, vx: number, vy: number): void {
  s[S.ballVX] = toUnits(vx);
  s[S.ballVY] = toUnits(vy);
}

const speed = (s: SimState) => Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY])) * TICK_RATE;

const solid = createContact();

/** How deep the ball is in the pitch, a wall, a goal or the score cubes. Beside the table it only meets the floor. */
function sunk(s: SimState): number {
  const z = toMm(s[S.ballZ]);
  const beside = Math.abs(ballX(s)) > TABLE_HALF_X || Math.abs(ballY(s)) > TABLE_HALF_Y;
  let depth = (beside || z < TABLE_BOTTOM ? ROOM_FLOOR : 0) + BALL_R - z;
  for (const shape of ARENAS.standard.solids) {
    solidContact(shape, ballX(s), ballY(s), z, solid);
    depth = Math.max(depth, -solid.gap);
  }
  return depth;
}

/** Faster than a push, in mm per tick. */
const SHOT = 1500 / TICK_RATE;

/** Plays the ticks and returns the top speed of the ball and that of the foot at that moment. */
function shot(s: SimState, ticks: number, spin: number): { ball: number; foot: number } {
  let top = { ball: 0, foot: 0 };
  for (let i = 0; i < ticks; i++) {
    step(s, holdRod(5, spin));
    const foot = Math.abs(s[rodBase(5) + R.spin]) * RAD_PER_UNIT * LEG_LENGTH;
    if (ballSpeed(s) > top.ball) top = { ball: ballSpeed(s), foot };
  }
  return top;
}

describe('ball and walls', () => {
  test('a full-speed ball never goes through the table, whatever its path', () => {
    const next = random(11);
    for (let run = 0; run < 400; run++) {
      const s = createState({ ball: [next() * 80 - 40, (next() * 2 - 1) * 320] });
      const a = next() * 2 * Math.PI;
      shoot(s, BALL_MAX_SPEED * Math.cos(a), BALL_MAX_SPEED * Math.sin(a));
      for (let i = 0; i < 120; i++) {
        step(s, createInput());
        expect(sunk(s)).toBeLessThan(0.3);
      }
    }
  });

  test('a ball at the goal mouth scores for the attacking team', () => {
    for (const [dir, score, other] of [
      [1, S.score_team_1, S.score_team_2],
      [-1, S.score_team_2, S.score_team_1],
    ]) {
      const s = createState({ ball: [dir * 570, 60] });
      shoot(s, dir * BALL_MAX_SPEED, 0);
      for (let i = 0; i < 5; i++) step(s, createInput());
      expect(s[score]).toBe(1);
      expect(s[other]).toBe(0);
    }
  });

  test('a wall hit takes a little speed off the ball', () => {
    const s = createState({ ball: [0, FIELD_HALF_Y - BALL_R - 1] });
    shoot(s, 0, 8 / STEPS);
    const before = speed(s);
    step(s, createInput());
    expect(ballY(s)).toBeLessThan(FIELD_HALF_Y - BALL_R);
    expect(toMm(s[S.ballVY])).toBeLessThan(0);
    const after = speed(s);
    expect(after).toBeLessThan(before * 0.72);
    expect(after).toBeGreaterThan(before * 0.6);
  });

  test('a ball that rolls slowly over the line is a goal, and never stops behind it', () => {
    for (const dir of [1, -1]) {
      for (let mmPerSecond = 20; mmPerSecond <= 400; mmPerSecond += 10) {
        const s = createState({ ball: [dir * 585, 40] });
        shoot(s, (dir * mmPerSecond) / TICK_RATE, 0);
        for (let i = 0; i < TICK_RATE && s[S.goalTimer] === 0; i++) step(s, createInput());
        const scored = s[dir > 0 ? S.score_team_1 : S.score_team_2] === 1;
        expect(scored).toBe(Math.abs(ballX(s)) > FIELD_HALF_X);
        if (mmPerSecond >= 100) expect(scored).toBe(true);
      }
    }
  });

  test('a ball at rest between the keeper and the line can be played or comes back', () => {
    const dead: number[] = [];
    for (let x = 540; x <= FIELD_HALF_X; x += 2) {
      const moved = [1500, -1500].some((spin) => {
        const s = createState({ ball: [x, 0] });
        for (let i = 0; i < 120; i++) step(s, holdRod(7, i < 60 ? spin : -spin));
        return s[S.goalTimer] > 0 || Math.abs(ballX(s) - x) > 5;
      });
      if (!moved) dead.push(x);
    }
    expect(dead).toEqual([]);
  });

  test('a ball wide of the goal bounces back', () => {
    const s = createState({ ball: [570, 105] });
    shoot(s, BALL_MAX_SPEED, 0);
    step(s, createInput());
    expect(s[S.score_team_1]).toBe(0);
    expect(s[S.ballVX]).toBeLessThan(0);
  });

  test('a ball on the post is deflected', () => {
    const s = createState({ ball: [540, 88] });
    shoot(s, 20 / STEPS, 0);
    for (let i = 0; i < 4 * STEPS; i++) step(s, createInput());
    expect(Math.abs(toMm(s[S.ballVY]))).toBeGreaterThan(1);
  });

  test('after a goal the ball comes back to its spot at rest', () => {
    const s = createState({ ball: [570, 60] });
    shoot(s, 40 / STEPS, 0);
    for (let i = 0; i < GOAL_PAUSE_TICKS + 40 * STEPS; i++) step(s, createInput());
    expect(s[S.score_team_1]).toBe(1);
    expect(s[S.goalTimer]).toBe(0);
    expect(ballX(s)).toBeCloseTo(570, 0);
    expect(speed(s)).toBe(0);
  });

  test('the tenth goal stays at 10 until the ball returns, then the score resets', () => {
    const s = createState({ ball: [570, 60] });
    s[S.score_team_1] = MAX_SCORE - 1;
    s[S.score_team_2] = 4;
    shoot(s, 40 / STEPS, 0);
    for (let i = 0; i < 5; i++) step(s, createInput());
    expect(s[S.score_team_1]).toBe(MAX_SCORE);
    expect(s[S.score_team_2]).toBe(4);
    for (let i = 0; i < GOAL_PAUSE_TICKS + 2; i++) step(s, createInput());
    expect(s[S.goalTimer]).toBe(0);
    expect(s[S.score_team_1]).toBe(0);
    expect(s[S.score_team_2]).toBe(0);
  });

  test('the raised corners bring the ball back into reach', () => {
    const s = createState({ ball: [580, 320] });
    for (let i = 0; i < 3 * TICK_RATE; i++) step(s, createInput());
    expect(Math.abs(ballX(s)) < 464 || Math.abs(ballY(s)) < 130).toBe(true);
  });
});

describe('ball and figures', () => {
  test('a still figure stops a full-speed ball from either side at every sub-tick offset', () => {
    for (const dir of [1, -1]) {
      for (let offset = 0; offset < 90; offset++) {
        const s = createState({ ball: [225 - dir * (60 + offset), 0] });
        // Leaves out the midfield rod, which is in the way on one side.
        s[rodBase(4) + R.y] = toUnits(60);
        shoot(s, dir * BALL_MAX_SPEED, 0);
        for (let i = 0; i < 4; i++) step(s, holdRod(5));
        expect(dir * (ballX(s) - 225)).toBeLessThan(0);
        expect(figureGap(s)).toBeGreaterThan(-0.5);
      }
    }
  });

  test('the fastest flick never passes through the ball', () => {
    for (let mm = 24; mm <= 60; mm++) {
      const s = createState({ ball: [225 + mm, 0] });
      for (let i = 0; i < 40; i++) step(s, holdRod(5, -300));
      expect(shot(s, 24, 30000).ball).toBeGreaterThan(SHOT);
      expect(ballX(s) - 225).toBeGreaterThan(mm);
    }
  });

  test('figures on neighbouring rows never overlap, however they turn', () => {
    // Every part of a figure stays within this distance of its bar.
    const corner = Math.hypot(LEG_LENGTH - FOOT_EDGE, TOE_HALF_THICKNESS - FOOT_EDGE) + FOOT_EDGE;
    const shoulder = Math.hypot(LEG_LENGTH - FOOT_SHOULDER, FOOT_HALF_THICKNESS);
    const torso = Math.hypot(TORSO_BOTTOM, TORSO_HALF_THICKNESS);
    const reach = Math.max(corner, shoulder, torso, HEAD_HEIGHT + HEAD_R);
    for (let i = 1; i < RODS.length; i++) {
      expect(RODS[i].x - RODS[i - 1].x).toBeGreaterThan(2 * reach);
    }
  });

  test('a ball at rest anywhere along the table can be played, or is dead and comes back', () => {
    const dead: number[] = [];
    for (let x = -580; x <= 580; x += 2) {
      let moved = false;
      for (let rod = 0; rod < RODS.length; rod++) {
        if (Math.abs(x - RODS[rod].x) > LEG_LENGTH + 2 * BALL_R) continue;
        for (const spin of [1500, -1500]) {
          const s = createState({ ball: [x, 0] });
          // Every other rod has a figure on the centre line already.
          if (RODS[rod].count === 2) s[rodBase(rod) + R.y] = toUnits(120);
          for (let i = 0; i < 60; i++) step(s, holdRod(rod, spin));
          for (let i = 0; i < 60; i++) step(s, holdRod(rod, -spin));
          if (Math.abs(ballX(s) - x) > 5) moved = true;
        }
      }
      const s = createState({ ball: [x, 0] });
      for (let i = 0; i <= STRANDED_TICKS; i++) step(s, createInput());
      const returned = s[S.goalTimer] > 0;
      if (returned) dead.push(x);
      // Exactly the places that no foot can play are dead.
      expect(moved).toBe(!returned);
    }
    // Only a narrow strip halfway between two rows.
    for (const x of dead) {
      expect(Math.min(...RODS.map((rod) => Math.abs(rod.x - x)))).toBeGreaterThan(68);
    }
  }, 30000);

  test('a rod keeps turning past the top instead of stopping there', () => {
    const s = createState({ ball: [0, 300] });
    const start = s[rodBase(5) + R.angle];
    for (let i = 0; i < 40 * STEPS; i++) step(s, holdRod(5, 4000 / STEPS));
    const mid = s[rodBase(5) + R.angle];
    expect(mid).toBeGreaterThan(start + 2 ** 23);
    for (let i = 0; i < 40 * STEPS; i++) step(s, holdRod(5, 4000 / STEPS));
    expect(s[rodBase(5) + R.angle]).toBeGreaterThan(mid);
    expect(s[rodBase(5) + R.angle] - start).toBeGreaterThan(2 ** 24);
  });

  test('a harder flick shoots harder, up to what the weight of the row allows', () => {
    let last = 0;
    for (const spin of [600, 900, 1200, 1500]) {
      const s = createState(PRACTICE_LAYOUTS[0](0));
      for (let i = 0; i < 40; i++) step(s, holdRod(5, -150));
      const { ball } = shot(s, 100, spin);
      expect(ball).toBeGreaterThan(last);
      last = ball;
    }
  });

  test('a sliding foot hits a ball on its side and the ball then separates', () => {
    for (const share of [0.02, 0.05, 0.1, 0.2]) {
      const slide = Math.round(share * SLIDE_INPUT_ONE);
      const s = createState({ ball: [225, 20], rods: { 5: 0 } });
      for (let i = 0; i < 6; i++) step(s, holdRod(5, 0, slide));
      expect(ballY(s)).toBeGreaterThan(20);
      expect(toMm(s[S.ballVY])).toBeGreaterThan(0);
      for (let i = 0; i < 10; i++) step(s, holdRod(5, 0));
      expect(figureGap(s)).toBeGreaterThan(1);
    }
  });

  test('a pixel-slow turn does not lock the ball to the figure', () => {
    const s = createState({ ball: [252, 0], rods: { 5: 0 } });
    const start = ballX(s);
    for (let i = 0; i < 12; i++) step(s, holdRod(5, 80));
    for (let i = 0; i < 8; i++) step(s, holdRod(5, 0));
    expect(ballX(s)).toBeGreaterThan(start);
    expect(figureGap(s)).toBeGreaterThan(1);
  });

  test('a slide into the corner of the leg deflects the ball and lets it leave', () => {
    const s = createState({ ball: [243, 16], rods: { 5: 0 } });
    const slide = Math.round(0.2 * SLIDE_INPUT_ONE);
    for (let i = 0; i < 8; i++) step(s, holdRod(5, 0, slide));
    expect(speed(s)).toBeGreaterThan(20);
    expect(figureGap(s)).toBeGreaterThan(1);
  });

  test('a gentle turn lets the ball leave instead of pulling it back into reach', () => {
    for (const [rod, start, sign, spin] of [
      [5, 248.5, 1, 120],
      [2, -248.5, -1, -120],
    ] as const) {
      const s = createState({ ball: [start, 0], rods: { [rod]: 0 } });
      for (let i = 0; i < 80; i++) step(s, holdRod(rod, spin));
      const reach = sign * (ballX(s) - RODS[rod].x);
      expect(reach).toBeGreaterThan(40);
      expect(figureGap(s)).toBeGreaterThan(1);
    }
  });

  test('a small tilt still hits the ball and the ball then leaves', () => {
    const s = createState({ ball: [248.5, 0], rods: { 5: 0 } });
    for (let i = 0; i < 200; i++) {
      const now = (s[rodBase(5) + R.angle] / 2 ** 24) * 360;
      step(s, holdRod(5, now < 27.6 ? 40 : 0));
    }
    const start = ballX(s);
    for (let i = 0; i < 8; i++) step(s, holdRod(5, 120));
    expect(ballX(s)).toBeGreaterThan(start);
    expect(figureGap(s)).toBeGreaterThan(0.5);
  });

  test('a slide and a turn can both send the ball away from the figure', () => {
    const travel = 0.4;
    const slide = createState({ ball: [225, 20], rods: { 5: 0 } });
    const turn = createState({ ball: [248.5, 0], rods: { 5: 0 } });
    const slideInput = Math.round((travel / SLIDE_MAX) * SLIDE_INPUT_ONE);
    const turnInput = Math.round(travel / (SPIN_INPUT_SHIFT * RAD_PER_UNIT * LEG_LENGTH));
    for (let i = 0; i < 8; i++) {
      step(slide, holdRod(5, 0, slideInput));
      step(turn, holdRod(5, turnInput));
    }
    expect(Math.hypot(toMm(slide[S.ballVX]), toMm(slide[S.ballVY]))).toBeGreaterThan(0);
    expect(Math.hypot(toMm(turn[S.ballVX]), toMm(turn[S.ballVY]))).toBeGreaterThan(0);
    for (let i = 0; i < 10; i++) {
      step(slide, holdRod(5, 0));
      step(turn, holdRod(5, 0));
    }
    expect(figureGap(slide)).toBeGreaterThan(1);
    expect(figureGap(turn)).toBeGreaterThan(0.5);
  });

  test('a corner hit sends the ball toward that corner', () => {
    const s = createState({ ball: [248, 16], rods: { 5: 0 } });
    for (let i = 0; i < 6; i++) step(s, holdRod(5, -200));
    expect(shot(s, 24, 1800).ball).toBeGreaterThan(SHOT);
    expect(Math.abs(toMm(s[S.ballVY]))).toBeGreaterThan(0.2);
    expect(figureGap(s)).toBeGreaterThan(1);
  });

  test('a flick sends the ball at the speed of the foot', () => {
    const s = createState(PRACTICE_LAYOUTS[0](0));
    for (let i = 0; i < 40; i++) step(s, holdRod(5, -150));
    const { ball, foot } = shot(s, 100, 1800);
    expect(ball).toBeGreaterThan(SHOT);
    expect(ball).toBeGreaterThan(foot * 0.9);
    expect(ball).toBeLessThan(foot * 1.5);
  });

  test('sliding while shooting gives the ball sideways speed', () => {
    const s = createState(PRACTICE_LAYOUTS[0](0));
    const slide = 400;
    for (let i = 0; i < 2; i++) step(s, holdRod(5, 0, slide));
    for (let i = 0; i < 12 * STEPS; i++) step(s, holdRod(5, 900 / STEPS, slide));
    expect(toMm(s[S.ballVY])).toBeGreaterThan(0.3 / STEPS);
  });

  test('a slow ball meets a still figure without bouncing away or sticking', () => {
    const s = createState({ ball: [225 - 40, 0] });
    shoot(s, 0.8 / STEPS, 0);
    for (let i = 0; i < 80; i++) step(s, createInput());
    expect(toMm(s[S.ballVX])).toBeGreaterThanOrEqual(0);
    expect(toMm(s[S.ballVX])).toBeLessThan(0.2);
    expect(ballX(s)).toBeLessThan(225);
  });

  test('a fast ball bounces off a still figure instead of sticking to it', () => {
    const s = createState({ ball: [525 - 40, 0], rods: { 7: 0 } });
    shoot(s, 3500 / TICK_RATE, 0);
    for (let i = 0; i < 8; i++) step(s, createInput());
    expect(ballX(s)).toBeLessThan(525);
    expect(toMm(s[S.ballVX])).toBeLessThan(3500 / TICK_RATE);
    expect(figureGap(s)).toBeGreaterThan(-0.5);
  });

  test('a foot pressed on the ball does not pin it or drag it along', () => {
    const s = createState({ ball: [265, 0], rods: { 5: 0 } });
    s[rodBase(5) + R.angle] = s[rodBase(5) + R.target] = Math.floor((2 ** 24 * 45) / 360);
    const startX = ballX(s);
    const startY = ballY(s);
    for (let i = 0; i < 24; i++) step(s, holdRod(5, -80, Math.round(0.2 * SLIDE_INPUT_ONE)));
    expect(Math.hypot(ballX(s) - startX, ballY(s) - startY)).toBeGreaterThan(4);
    expect(figureGap(s)).toBeGreaterThan(1);
  });

  test('a leaning corner under the ball still lets the row slide', () => {
    // The lower corner sits under the ball. Sliding toward that corner used to
    // freeze the row, because the overlap was treated as a jam.
    const s = createState({ ball: [RODS[5].x + 64, 10], rods: { 5: 0 } });
    const angle = degToAngle(51);
    s[rodBase(5) + R.angle] = angle;
    s[rodBase(5) + R.target] = angle;
    const y0 = toMm(s[rodBase(5) + R.y]);
    const ballY0 = ballY(s);
    for (let i = 0; i < 20; i++) step(s, holdRod(5, 0, Math.round(0.2 * SLIDE_INPUT_ONE)));
    expect(toMm(s[rodBase(5) + R.y]) - y0).toBeGreaterThan(20);
    expect(Math.abs(ballY(s) - ballY0)).toBeGreaterThan(1);
  });

  test('a ball pinched against the side wall holds the row back until it has slipped out', () => {
    // The outer attacker slides the ball into the wall and cannot go through it.
    const s = createState({ ball: [225, 300], rods: { 5: 60 } });
    let heldBack = 0;
    for (let i = 0; i < 240; i++) {
      step(s, holdRod(5, 0, SLIDE_INPUT_ONE));
      expect(figureGap(s)).toBeGreaterThan(-1);
      if (Math.abs(ballX(s) - 225) < 8 && s[rodBase(5) + R.vy] === 0) heldBack++;
    }
    expect(heldBack).toBeGreaterThan(5);
    expect(Math.abs(ballX(s) - 225)).toBeGreaterThan(30);
    expect(toMm(s[rodBase(5) + R.y])).toBe(RODS[5].travel);
  });

  test('a ball pinched against the side wall slips out, wherever the figure catches it', () => {
    for (const side of [1, -1]) {
      for (const deg of [0, 10, 30, -20]) {
        for (const speed of [100, 500, 2000]) {
          for (let off = -9; off <= 9; off += 1.5) {
            const x = RODS[5].x + Math.tan((deg * Math.PI) / 180) * BALL_ARM + off;
            const s = createState({ ball: [x, side * (FIELD_HALF_Y - BALL_R)], rods: { 5: side * 98 } });
            s[rodBase(5) + R.angle] = s[rodBase(5) + R.target] = degToAngle(deg);
            const slide = Math.round((side * speed * SLIDE_INPUT_ONE) / (SLIDE_MAX * TICK_RATE));
            // The hand moves 16 mm, more than the 6 mm to the ball, and then keeps still.
            const moving = (16 / speed) * TICK_RATE;
            let fastest = 0;
            for (let i = 0; i < 0.6 * TICK_RATE; i++) {
              step(s, holdRod(5, 0, i < moving ? slide : 0));
              fastest = Math.max(fastest, ballSpeed(s) * TICK_RATE);
            }
            expect(Math.abs(ballX(s) - x)).toBeGreaterThan(8);
            expect(fastest).toBeLessThan(3000);
          }
        }
      }
    }
  });

  test('a ball pinched against the end wall slips out sideways', () => {
    for (let off = -9; off <= 9; off += 1.5) {
      const s = createState({ ball: [FIELD_HALF_X - BALL_R, 118 + off], rods: { 7: 118 } });
      for (let i = 0; i < 0.6 * TICK_RATE; i++) step(s, holdRod(7, i < 200 ? 55 : 0));
      expect(Math.abs(ballY(s) - 118 - off)).toBeGreaterThan(8);
    }
  });

  test('a row speeds up only as its weight allows, ends where the hand is, and stops at once', () => {
    const s = createState({ ball: [0, 300] });
    const y = () => toMm(s[rodBase(5) + R.y]);
    const travel = () => s[rodBase(5) + R.angle] * RAD_PER_UNIT * BALL_ARM;
    // The hand slides 40 mm and turns the foot by about 40 mm, both in two ticks.
    const slide = 20 / SLIDE_MAX;
    const spin = Math.round(20 / BALL_ARM / RAD_PER_UNIT / SPIN_INPUT_SHIFT);
    const [endY, endTravel] = [40, 2 * spin * SPIN_INPUT_SHIFT * RAD_PER_UNIT * BALL_ARM];
    let speeds = [0, 0];
    let top = 0;
    for (let i = 0; i < 30; i++) {
      const before = [y(), travel()];
      step(s, i < 2 ? holdRod(5, spin, Math.round(slide * SLIDE_INPUT_ONE)) : holdRod(5));
      const now = [y() - before[0], travel() - before[1]];
      now.forEach((v, k) => {
        expect(v).toBeGreaterThanOrEqual(0);
        // Turning is weighed by how far it moves the ball, which this distance only comes close to.
        expect(v - speeds[k]).toBeLessThan(k === 0 ? HAND_ACCEL + 1e-3 : HAND_ACCEL * 1.15);
        top = Math.max(top, v);
      });
      speeds = now;
    }
    expect(y()).toBeCloseTo(endY, 2);
    expect(travel()).toBeCloseTo(endTravel, 2);
    expect(top).toBeGreaterThan(0.85 * Math.sqrt(2 * HAND_ACCEL * 40));
    expect(speeds).toEqual([0, 0]);
  });

  test('a row that lags behind catches up no faster than the hand moved', () => {
    const s = createState({ ball: [0, 300] });
    // The hand slides at 2 m/s from one tick to the next, for 60 ms.
    const hand = 2000 / TICK_RATE;
    const slide = Math.round((hand / SLIDE_MAX) * SLIDE_INPUT_ONE);
    const ticks = Math.round(0.06 * TICK_RATE);
    for (let i = 0; i < 2 * ticks; i++) {
      step(s, holdRod(5, 0, i < ticks ? slide : 0));
      expect(toMm(s[rodBase(5) + R.vy])).toBeLessThan(hand + 1e-3);
    }
    expect(toMm(s[rodBase(5) + R.y])).toBeCloseTo(hand * ticks, 1);
  });

  test('wild play keeps the ball out of the table and the figures', () => {
    let shots = 0;
    let ticks = 0;
    let squeezed = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = createState(PRACTICE_LAYOUTS[seed % PRACTICE_LAYOUTS.length]((seed % 2) as 0 | 1));
      const inputs = wildInputs(seed);
      const respawn = random(seed);
      for (let i = 0; i < 5000; i++) {
        if (i % 200 === 199) {
          const a = respawn() * 2 * Math.PI;
          s[S.ballVZ] = toUnits(BALL_MAX_SPEED * respawn() * 0.3);
          shoot(s, BALL_MAX_SPEED * respawn() * Math.cos(a), BALL_MAX_SPEED * respawn() * Math.sin(a));
        }
        const waiting = s[S.goalTimer] > 0;
        const before = ballSpeed(s);
        step(s, inputs());
        if (ballSpeed(s) > before + SHOT) shots++;
        expect(sunk(s)).toBeLessThan(0.05);
        // The ball may be put back on its spot inside a figure; it is pushed out at once.
        if (waiting) continue;
        ticks++;
        const gap = figureGap(s);
        // Two feet from opposite sides can squeeze the ball for a moment.
        expect(gap).toBeGreaterThan(-BALL_R / 2);
        if (gap < -0.3) squeezed++;
      }
    }
    expect(shots).toBeGreaterThan(100);
    expect(squeezed / ticks).toBeLessThan(0.001);
  });
});

test('a rod let go keeps turning instead of being pulled upright', () => {
  const s = createState({ ball: [0, 0] });
  for (let i = 0; i < 4; i++) step(s, holdRod(5, 5000));
  const released = s[rodBase(5) + R.angle];
  const spin = s[rodBase(5) + R.spin];
  step(s, createInput());
  expect(s[rodBase(5) + R.angle]).toBeGreaterThan(released);
  expect(Math.abs(s[rodBase(5) + R.spin])).toBeGreaterThan(Math.abs(spin) * 0.4);
  const after = s[rodBase(5) + R.angle];
  for (let i = 0; i < 20; i++) step(s, createInput());
  expect(s[rodBase(5) + R.angle]).toBeGreaterThan(after);
});

test('two rods can be flicked in the same tick, each by its own amount', () => {
  const alone = [3, 5].map((rod, i) => {
    const s = createState({ ball: [0, 300] });
    for (let t = 0; t < 10; t++) step(s, holdRod(rod, [500, -900][i]));
    return s[rodBase(rod) + R.angle];
  });
  const s = createState({ ball: [0, 300] });
  const both = holdRod(3, 500);
  both.set(holdRod(5, -900).subarray(5 * I.size, 6 * I.size), 5 * I.size);
  for (let t = 0; t < 10; t++) step(s, both);
  expect([3, 5].map((rod) => s[rodBase(rod) + R.angle])).toEqual(alone);
  expect(alone[0]).toBeGreaterThan(0);
  expect(alone[1]).toBeLessThan(0);
});

test('input flags address one rod only', () => {
  const s = createState({ ball: [0, 0] });
  const input = createInput();
  input[3 * I.size + I.hold] = 1;
  input[3 * I.size + I.spin] = 500;
  for (let i = 0; i < 10; i++) step(s, input);
  RODS.forEach((_, rod) => {
    expect(s[rodBase(rod) + R.angle] !== 0).toBe(rod === 3);
  });
});
