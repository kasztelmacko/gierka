import { describe, expect, test } from 'bun:test';
import { createState, S, START_LAYOUT, team_1, team_2, TEAM_RODS, TICK_RATE, toUnits } from '../src/core/index.ts';
import { Touches } from '../src/server/touches.ts';

/** Speed per tick of a ball with this many km/h. */
const kmh = (speed: number) => toUnits((speed / 3.6) * 1000) / TICK_RATE;

function match() {
  const state = createState(START_LAYOUT);
  const touches = new Touches();
  const go = (steps: number, speed: number, ...rods: number[]) => {
    state[S.ballVX] = kmh(speed);
    for (let i = 0; i < steps; i++, state[S.tick]++) touches.follow(state, rods.reduce((bits, rod) => bits | (1 << rod), 0));
  };
  return { state, touches, go };
}

test('the ball belongs to the row that touched it last', () => {
  const { state, touches, go } = match();
  go(50, 5);
  go(10, 5, 2);
  go(90, 5);
  go(20, 5, 2, 4);
  go(30, 5, 4);
  // A countdown counts for nobody, and neither does the new ball after it.
  state[S.goalTimer] = 100;
  go(100, 0);
  state[S.goalTimer] = 0;
  go(100, 5);
  expect([touches.time[2], touches.time[4]]).toEqual([120, 30]);
});

test('the best shot is the fastest ball that a row made faster', () => {
  const { touches, go } = match();
  go(5, 4);
  go(5, 12, 3);
  go(5, 20);
  go(5, 8);
  go(5, 9, 3);
  go(5, 15);
  expect(touches.best[3]).toBeCloseTo(20, 1);
  // The keeper stops a fast ball, which leaves slower than it came.
  go(5, 30);
  go(3, 30, 0);
  go(5, 25);
  expect(touches.best[0]).toBe(0);
});

describe('a save', () => {
  const [keeper, defence] = TEAM_RODS[team_1];
  const striker = TEAM_RODS[team_2][3];
  /** A shot of the striker at the goal of team 1 that ends up this far from its middle, in mm. */
  const shoot = (speed: number, y = 0) => {
    const all = match();
    all.state[S.ballY] = toUnits(y);
    all.go(3, 0, striker);
    all.go(10, -speed);
    return all;
  };

  test('is a shot that was going in and does not after a touch, also if the ball is held', () => {
    const { touches, go } = shoot(20);
    go(1, 10, keeper);
    go(TICK_RATE + 1, 10);
    expect(touches.saves.count[keeper]).toBe(1);
    const held = shoot(20);
    held.go(100, 0, defence);
    held.go(TICK_RATE + 1, 15);
    expect(held.touches.saves.count[defence]).toBe(1);
  });

  test('counts once, for the row that keeps the ball out', () => {
    const { touches, go } = shoot(20);
    go(2, -15, defence);
    go(5, -15);
    go(2, 5, keeper);
    go(TICK_RATE + 1, 5);
    expect([touches.saves.count[defence], touches.saves.count[keeper]]).toEqual([0, 1]);
  });

  test('is nothing else: a wide or slow ball, a pass back of the own team, or a goal', () => {
    for (const { touches, go } of [shoot(20, 200), shoot(3)]) {
      go(2, 5, keeper);
      go(TICK_RATE + 1, 5);
      expect(touches.saves.count[keeper]).toBe(0);
    }
    const back = match();
    back.go(3, 0, defence);
    back.go(5, -20);
    back.go(2, 5, keeper);
    back.go(TICK_RATE + 1, 5);
    expect(back.touches.saves.count[keeper]).toBe(0);
    const goal = shoot(20);
    goal.go(2, -15, keeper);
    goal.go(5, -15);
    goal.state[S.score_team_2]++;
    goal.state[S.goalTimer] = 100;
    goal.go(100, 0);
    expect(goal.touches.saves.count[keeper]).toBe(0);
    // Off the goalie to the side, and then off a wall into the goal.
    const wall = shoot(20);
    wall.go(2, 5, keeper);
    wall.go(20, 5);
    wall.state[S.score_team_2]++;
    wall.state[S.goalTimer] = 100;
    wall.go(100, 0);
    expect(wall.touches.saves.count[keeper]).toBe(0);
  });

  test('stays one if the other team scores from the rebound, or the ball leaves play', () => {
    const { state, touches, go } = shoot(20);
    go(2, 5, keeper);
    go(20, 5);
    go(2, -20, striker);
    go(5, -20);
    state[S.score_team_2]++;
    state[S.goalTimer] = 100;
    go(100, 0);
    expect(touches.saves.count[keeper]).toBe(1);
    const out = shoot(20);
    out.go(2, 5, keeper);
    out.go(20, 5);
    out.state[S.goalTimer] = 100;
    out.go(100, 0);
    expect(out.touches.saves.count[keeper]).toBe(1);
  });
});
