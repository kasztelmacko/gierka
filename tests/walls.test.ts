import { describe, expect, test } from 'bun:test';
import {
  BALL_MAX_SPEED, BALL_R, createInput, createState, FIELD_HALF_X, FIELD_HALF_Y, GOAL_PAUSE_TICKS, MAX_SCORE, S, step,
  TICK_RATE, toMm,
} from '../src/core/index.ts';
import { ballX, ballY, holdRod, random, STEPS } from './helpers.ts';
import { shoot, speed, sunk } from './collision-helpers.ts';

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
