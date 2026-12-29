import { describe, expect, test } from 'bun:test';
import { createState, R, rodBase, START_LAYOUT, TEAM_RODS, TICK_RATE, TURN } from '../src/core/index.ts';
import { Spins } from '../src/server/spins.ts';

const ROW = TEAM_RODS[0][2];
const DEGREE = TURN / 360;

/** A row that is turned by hand, two degrees a step. */
function row() {
  const state = createState(START_LAYOUT);
  const spins = new Spins();
  const step = (degrees: number, touched = false) => {
    const at = rodBase(ROW) + R.angle;
    state[at] += Math.round(degrees * DEGREE);
    // As the physics does it.
    if (state[at] > TURN) state[at] -= TURN;
    if (state[at] < -TURN) state[at] += TURN;
    spins.follow(state, touched ? 1 << ROW : 0);
  };
  const turn = (degrees: number) => {
    for (let i = 0; i < Math.abs(degrees) / 2; i++) step(2 * Math.sign(degrees));
  };
  const rest = (seconds: number) => {
    for (let i = 0; i < seconds * TICK_RATE; i++) step(0);
  };
  return { turn, rest, hit: () => step(0, true), spun: () => spins.spun(ROW), forget: () => spins.forget() };
}

describe('a row spun around', () => {
  for (const way of [1, -1]) {
    test(`when it turned 360 degrees before or after the hit, ${way > 0 ? 'right' : 'left'}`, () => {
      for (const [before, after, spun] of [[350, 0, false], [366, 0, true], [800, 0, true], [0, 350, false], [0, 366, true], [300, 300, false]] as const) {
        const { turn, hit, spun: found } = row();
        turn(way * before);
        hit();
        turn(way * after);
        expect({ before, after, spun: found() }).toEqual({ before, after, spun });
      }
    });
  }

  test('also with quick taps of a key, but not with rests in between', () => {
    for (const [pause, spun] of [[0.1, true], [0.3, false]] as const) {
      const { turn, rest, hit, spun: found } = row();
      for (let i = 0; i < 7; i++) {
        rest(pause);
        turn(70);
      }
      hit();
      expect(found()).toBe(spun);
    }
  });

  test('not when it turned back in between, but a small push back does not matter', () => {
    for (const [back, spun] of [[-40, false], [-6, true]] as const) {
      const { turn, hit, spun: found } = row();
      turn(200);
      turn(back);
      turn(200);
      hit();
      expect(found()).toBe(spun);
    }
  });

  test('only for the last hit, and not after a new ball', () => {
    const { turn, rest, hit, spun, forget } = row();
    turn(400);
    hit();
    expect(spun()).toBe(true);
    rest(0.5);
    turn(60);
    hit();
    expect(spun()).toBe(false);
    turn(400);
    expect(spun()).toBe(true);
    forget();
    expect(spun()).toBe(false);
  });
});
