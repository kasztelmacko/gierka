import { describe, expect, test } from 'bun:test';
import {
  ARENA_IDS, type ArenaId, ARENAS, BALL_R, createInput, createState, GOAL_PAUSE_TICKS, hashState, isOutside, RAIL_TOP,
  R, RODS, rodBase, S, type SimState, step, TICK_RATE, toMm, toUnits,
} from '../src/core/index.ts';
import { createContact, solidContact } from '../src/core/collision.ts';
import { parseSettings, writeSettings } from '../src/client/settings/settings.ts';
import { readLook } from '../src/net/look.ts';
import { World } from '../src/net/world.ts';
import { holdRod, random } from './helpers.ts';

const NEW = ARENA_IDS.filter((id) => id !== 'standard');
const OPEN_GOALS: readonly ArenaId[] = ['stadium', 'gym'];

/** Starts the ball in the air, in mm and mm per tick. */
function launch([x, y, z]: number[], [vx, vy, vz]: number[]): SimState {
  const s = createState({ ball: [150, 0] });
  const put = { ballX: x, ballY: y, ballZ: z + BALL_R, ballVX: vx, ballVY: vy, ballVZ: vz };
  for (const [key, value] of Object.entries(put)) s[S[key as keyof typeof put]] = toUnits(value);
  return s;
}
const place = (s: SimState) => [toMm(s[S.ballX]), toMm(s[S.ballY]), toMm(s[S.ballZ])] as const;

const contact = createContact();
/** How deep the ball is in something solid or in the ground. */
function sunk(s: SimState, id: ArenaId): number {
  const [x, y, z] = place(s);
  const floor = z < 0 || isOutside(ARENAS[id], x, y) ? ARENAS[id].ground : 0;
  let depth = floor + BALL_R - z;
  for (const solid of ARENAS[id].solids) {
    solidContact(solid, x, y, z, contact);
    depth = Math.max(depth, -contact.gap);
  }
  return depth;
}

describe.each([...NEW])('the %s', (id) => {
  test('plays exactly like the standard table while the ball stays below the walls', () => {
    const next = random(3);
    let compared = 0;
    for (let shot = 0; shot < 60; shot++) {
      const start = { ball: [next() * 1100 - 550, next() * 600 - 300] as const };
      const [here, there] = [createState(start), createState(start)];
      for (const s of [here, there]) s[S.ballVX] = 0;
      const [vx, vy] = [toUnits((next() - 0.5) * 24), toUnits((next() - 0.5) * 24)];
      for (const s of [here, there]) [s[S.ballVX], s[S.ballVY]] = [vx, vy];
      const input = holdRod(Math.floor(next() * RODS.length), next() * 3000 - 1500);
      for (let i = 0; i < TICK_RATE; i++) {
        step(here, input, id);
        step(there, input);
        if (toMm(there[S.ballZ]) > RAIL_TOP - BALL_R) break;
        if (hashState(here) !== hashState(there)) throw new Error(`differs at tick ${i} of shot ${shot}`);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(10000);
  });

  test('sends back every ball that flies out, which never sinks into anything on the way', () => {
    const next = random(4);
    let out = 0;
    for (let shot = 0; shot < 150; shot++) {
      const angle = next() * 2 * Math.PI;
      const speed = 4 + next() * 14;
      const s = launch([next() * 1000 - 500, next() * 500 - 250, 130], [speed * Math.cos(angle), speed * Math.sin(angle), next() * 8]);
      for (let i = 0; i < 8 * TICK_RATE && s[S.goalTimer] === 0; i++) {
        step(s, createInput(), id);
        if (sunk(s, id) > 0.05) throw new Error(`sunk in shot ${shot} at ${place(s)}`);
      }
      const [x, y, z] = place(s);
      // Nowhere can the ball stay where no figure reaches it.
      if (s[S.goalTimer] === 0) expect([Math.abs(x) < 600, Math.abs(y) < 340, z < 2 * BALL_R]).toEqual([true, true, true]);
      else if (isOutside(ARENAS[id], x, y)) out++;
    }
    expect(out).toBeGreaterThan(20);
  }, 20000);

  test('has ground outside, where a ball that flew over the wall lands', () => {
    const s = launch([150, 250, 120], [0, 8, 4]);
    for (let i = 0; i < TICK_RATE && s[S.goalTimer] === 0; i++) step(s, createInput(), id);
    expect(s[S.goalTimer]).toBe(GOAL_PAUSE_TICKS);
    let lowest = Infinity;
    for (let i = 0; i < GOAL_PAUSE_TICKS - 1; i++) {
      step(s, createInput(), id);
      lowest = Math.min(lowest, place(s)[2]);
    }
    expect(lowest).toBeCloseTo(ARENAS[id].ground + BALL_R, 1);
    expect([s[S.score_team_1], s[S.score_team_2]]).toEqual([0, 0]);
  });

  // Some goals are open above, as the test after these shows.
  test.if(!OPEN_GOALS.includes(id))('stops a ball that flies at what stands behind the goal', () => {
    for (const end of [1, -1]) {
      const s = launch([end * 500, 30, 115], [end * 12, 0, 1]);
      let furthest = 0;
      for (let i = 0; i < TICK_RATE && s[S.goalTimer] === 0; i++) {
        step(s, createInput(), id);
        furthest = Math.max(furthest, end * place(s)[0]);
      }
      expect(furthest).toBeLessThan(600);
    }
  });

  test('is the same for the server and a browser', () => {
    const next = random(5);
    const [server, browser] = [new World(), new World()];
    server.arena = browser.arena = id;
    const sent: number[] = [];
    for (let i = 0; i < 4000; i++) {
      const input = holdRod(Math.floor(next() * RODS.length), next() * 4000 - 2000);
      server.step(input);
      if (i % 40 === 0) {
        server.write(sent);
        browser.read(sent);
      } else browser.step(input);
    }
    server.write(sent);
    browser.read(sent);
    expect(browser.state).toEqual(server.state);
    expect(server.state[rodBase(0) + R.held]).toBeDefined();
  });
});

test.each(OPEN_GOALS)('a ball that flies over a goal of the %s is out of play, and no goal', (id) => {
  for (const end of [1, -1]) {
    const s = launch([end * 500, 30, 115], [end * 6, 0, 3]);
    for (let i = 0; i < TICK_RATE && s[S.goalTimer] === 0; i++) step(s, createInput(), id);
    expect(isOutside(ARENAS[id], place(s)[0], place(s)[1])).toBe(true);
    expect([s[S.goalTimer], s[S.score_team_1], s[S.score_team_2]]).toEqual([GOAL_PAUSE_TICKS, 0, 0]);
  }
});

test('a ball that flies into the stands of the stadium stays on top of them', () => {
  for (const [vx, vy] of [[0, 14], [0, -14], [11, 8], [-11, -8]]) {
    const s = launch([150, 0, 130], [vx, vy, 7]);
    for (let i = 0; i < TICK_RATE && s[S.goalTimer] === 0; i++) step(s, createInput(), 'stadium');
    let reached = 0;
    for (let i = 0; i < GOAL_PAUSE_TICKS - 1; i++) {
      step(s, createInput(), 'stadium');
      const [x, y, z] = place(s);
      const inStands = Math.abs(y) > 500 && Math.abs(y) < 750 && Math.abs(x) < 640;
      if (inStands) reached++;
      if (inStands && z < 60) throw new Error(`under the stands at ${place(s)}`);
    }
    if (vx === 0) expect(reached).toBeGreaterThan(0);
  }
});

test('the arena is part of the look, and anything unknown is the standard one', () => {
  for (const arena of ARENA_IDS) expect(readLook({ arena }).arena).toBe(arena);
  for (const arena of [undefined, null, 7, 'moon', 'mine', 'constructor']) expect(readLook({ arena }).arena).toBe('standard');
  const saved = writeSettings({ ...parseSettings(null), arena: 'castle' });
  expect(parseSettings(saved).arena).toBe('castle');
  // A new palette resets the colours only.
  expect(parseSettings(JSON.stringify({ ...JSON.parse(saved), palette: 'old' })).arena).toBe('castle');
});
