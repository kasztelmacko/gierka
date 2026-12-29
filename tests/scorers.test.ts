import { describe, expect, test } from 'bun:test';
import {
  createInput, createState, S, START_LAYOUT, step, team_1, team_2, TEAM_RODS, TICK_RATE, touchedRows,
} from '../src/core/index.ts';
import { PLACES, plays } from '../src/net/seats.ts';
import { type Goal, Scorers } from '../src/server/scorers.ts';
import { holdRod, PRACTICE_LAYOUTS } from './helpers.ts';

const KEEPER = 0;
const DEFENCE = 1;
const ATTACK = 3;
const one = TEAM_RODS[team_1];
const two = TEAM_RODS[team_2];

/** A match that is told by hand: who touches the ball, how fast it then goes to the goal of team 2, and the goals. */
function match() {
  const state = createState(START_LAYOUT);
  const scorers = new Scorers();
  const touch = (ticks: number, speed: number, rod: number) => {
    state[S.tick] += ticks;
    state[S.ballVX] = speed;
    scorers.follow(state, 1 << rod);
  };
  const goal = (ticks: number, word: number) => {
    state[S.tick] += ticks;
    state[word]++;
    return scorers.follow(state, 0);
  };
  return { scorers, touch, goal };
}

describe('who scored', () => {
  test('is the last row of the team that touched the ball', () => {
    const { touch, goal } = match();
    touch(1, 5000, one[DEFENCE]);
    touch(300, 5000, one[ATTACK]);
    expect(goal(5000, S.score_team_1)).toEqual({ rod: one[ATTACK], own: false });
  });

  test('is the shooter when the other team only deflects the shot', () => {
    const { touch, goal } = match();
    touch(1, 5000, one[ATTACK]);
    touch(100, 3000, two[DEFENCE]);
    touch(20, 3000, two[KEEPER]);
    expect(goal(30, S.score_team_1)).toEqual({ rod: one[ATTACK], own: false });
  });

  test('is an own goal of a team that had the ball for longer', () => {
    const { touch, goal } = match();
    touch(1, 5000, one[ATTACK]);
    touch(100, 0, two[DEFENCE]);
    touch(TICK_RATE, 3000, two[KEEPER]);
    expect(goal(30, S.score_team_1)).toEqual({ rod: two[KEEPER], own: true });
  });

  test('is an own goal when no shot was on its way, or nobody else touched the ball', () => {
    const away = match();
    away.touch(1, -5000, one[ATTACK]);
    away.touch(50, 5000, two[ATTACK]);
    expect(away.goal(50, S.score_team_1)).toEqual({ rod: two[ATTACK], own: true });
    const alone = match();
    alone.touch(1, -5000, one[KEEPER]);
    expect(alone.goal(50, S.score_team_2)).toEqual({ rod: one[KEEPER], own: true });
  });

  test('is nobody when the ball was thrown right in', () => {
    const { touch, goal, scorers } = match();
    touch(1, 5000, one[ATTACK]);
    scorers.forget();
    expect(goal(50, S.score_team_1)).toBeNull();
  });

  test('is one player for every row, in teams of one and of two', () => {
    for (const sizes of [[1, 1], [1, 2], [2, 1], [2, 2]] as const) {
      const places = PLACES.filter((place) => place % 2 < sizes[place < 2 ? 0 : 1]);
      for (const rod of [...one, ...two]) expect(places.filter((place) => plays(place, sizes, rod))).toHaveLength(1);
    }
    expect([0, 1].map((place) => plays(place, [2, 2], one[ATTACK]))).toEqual([false, true]);
    expect(plays(-1, [2, 2], one[ATTACK])).toBe(false);
  });
});

test('a real shot is noticed, and a ball that nobody touches is not', () => {
  const still = createState({ ball: [0, 0] });
  for (let i = 0; i < 20; i++) step(still, createInput());
  expect(touchedRows).toBe(0);

  const state = createState(PRACTICE_LAYOUTS[0](team_1));
  const scorers = new Scorers();
  let touched = 0;
  let goal: Goal | null = null;
  for (let i = 0; i < TICK_RATE * 3 && !goal; i++) {
    step(state, holdRod(one[ATTACK], i < 60 ? 400 : 0));
    touched |= touchedRows;
    goal = scorers.follow(state, touchedRows);
  }
  expect(touched & (1 << one[ATTACK])).not.toBe(0);
  if (state[S.score_team_1] > 0) expect(goal).toEqual({ rod: one[ATTACK], own: false });
});
