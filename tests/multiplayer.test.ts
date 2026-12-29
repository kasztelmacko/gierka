import { afterEach, describe, expect, test } from 'bun:test';
import type { Client } from 'colyseus';
import {
  BALL_R, createInput, createState, FIELD_HALF_X, GOAL_PAUSE_TICKS, I, INPUT_SIZE, RODS, S, SLIDE_INPUT_ONE, SPIN_INPUT_SHIFT,
  START_LAYOUT, TEAM_RODS, type TickInput, toMm, toUnits, TURN,
} from '../src/core/index.ts';
import { verdict } from '../src/client/ending.ts';
import { HandsInput, packStep, unpackStep } from '../src/net/hands.ts';
import { readLook } from '../src/net/look.ts';
import { coloredRows, PLACES, seatAt, WHOLE } from '../src/net/seats.ts';
import { ballAfterFoul, STEPS, World } from '../src/net/world.ts';
import { Hearing } from '../src/server/hearing.ts';
import { cleanName, TableRoom } from '../src/server/room.ts';
import { figureGap, random } from './helpers.ts';

const between = (next: () => number, limit: number) => Math.round((next() * 2 - 1) * limit);

/** Input for one step that moves all eight rows. */
function wildInput(next: () => number, slide = SLIDE_INPUT_ONE, turn = 32767) {
  const input = createInput();
  for (let i = 0; i < INPUT_SIZE; i += I.size) {
    input[i + I.slide] = between(next, slide);
    input[i + I.spin] = between(next, turn);
    input[i + I.hold] = next() < 0.5 ? 1 : 0;
  }
  return input;
}

describe('messages with the hands', () => {
  test('bring the own rows and nothing else', () => {
    const next = random(1);
    for (const seat of [...WHOLE, ...PLACES.map((place) => seatAt(place, [2, 2])!)]) {
      const message = new HandsInput();
      const sent = Array.from({ length: STEPS }, () => wildInput(next));
      sent.forEach((input, step) => packStep(input, seat, step, message));
      const own = seat.slots.map((slot) => TEAM_RODS[seat.team][slot]);
      sent.forEach((input, step) => {
        const got = createInput();
        unpackStep(message, step, seat, got);
        expect([...got]).toEqual([...input].map((n, i) => (own.includes(Math.floor(i / I.size)) ? n : 0)));
      });
    }
  });

  test('lose no movement when they arrive unevenly, and do not pile up', () => {
    const next = random(2);
    const seat = WHOLE[0];
    const at = TEAM_RODS[seat.team][3] * I.size;
    const hearing = new Hearing();
    const steps = Array.from({ length: STEPS }, createInput);
    const waiting: HandsInput[] = [];
    const messages = { next: () => waiting.shift(), get size() { return waiting.length; } };
    const onTheWay: HandsInput[] = [];
    let [sent, got] = [0, 0];
    for (let tick = 0; tick < 6000; tick++) {
      if (tick < 5000) {
        const message = new HandsInput();
        for (let step = 0; step < STEPS; step++) {
          const input = wildInput(next, SLIDE_INPUT_ONE / 4, 4000);
          sent += input[at + I.slide] + input[at + I.spin];
          packStep(input, seat, step, message);
        }
        onTheWay.push(message);
      }
      // Now and then nothing comes for up to half a second, then everything at once.
      if (tick % 700 > 60 && next() < 0.7) waiting.push(...onTheWay.splice(0));
      hearing.listen(messages, seat, steps);
      for (const input of steps) got += input[at + I.slide] + input[at + I.spin];
      if (tick % 700 > 300) expect(waiting.length).toBeLessThan(12);
    }
    expect(got).toBe(sent);
  });

  test('let go of the rows when they stay away', () => {
    const seat = WHOLE[0];
    const at = TEAM_RODS[seat.team][3] * I.size + I.hold;
    const steps = Array.from({ length: STEPS }, createInput);
    const hands = createInput();
    hands[at] = 1;
    const message = new HandsInput();
    for (let step = 0; step < STEPS; step++) packStep(hands, seat, step, message);
    const waiting = [message];
    const hearing = new Hearing();
    const messages = { next: () => waiting.shift(), size: 0 };
    for (let tick = 0; tick < 10; tick++) hearing.listen(messages, seat, steps);
    expect(steps[0][at]).toBe(1);
    for (let tick = 0; tick < 60; tick++) hearing.listen(messages, seat, steps);
    expect(steps[0][at]).toBe(0);
  });
});

test('a match that a browser takes over goes on exactly like the one on the server', () => {
  const next = random(3);
  const server = new World();
  server.seed = 77;
  server.toss(5);
  const sent: number[] = [];
  const browser = new World();
  let goals = 0;
  for (let round = 0; round < 60; round++) {
    server.write(sent);
    browser.read(sent);
    for (let i = 0; i < 480; i++) {
      const input = wildInput(next, SLIDE_INPUT_ONE / 6, 3000);
      if (server.step(input)) goals++;
      browser.step(input);
    }
    expect(browser.state).toEqual(server.state);
  }
  // A goal and the toss after it are in there too.
  expect(goals).toBeGreaterThan(0);
});

test('a match that is won tells each player how it ended', () => {
  const numbers = createState(START_LAYOUT);
  numbers[S.score_team_2] = 10;
  expect([verdict(numbers, 0), verdict(numbers, 1), verdict(numbers, null)]).toEqual(['Defeat', 'Victory', 'Game over']);
});

test('the lobby colours only the own rows for whoever shares a team', () => {
  const seen = (place: number, sizes: [number, number]) => ([0, 1] as const).map((team) => coloredRows(team, place, sizes));
  const all = [0, 1, 2, 3];
  expect(PLACES.map((place) => seen(place, [2, 2]))).toEqual([[[0, 1], []], [[2, 3], []], [[], [0, 1]], [[], [2, 3]]]);
  expect(seen(-1, [2, 2])).toEqual([all, all]);
  expect(seen(0, [1, 1])).toEqual([all, all]);
  expect(seen(0, [1, 0])).toEqual([all, []]);
});

describe('a room', () => {
  let room: TableRoom;
  const client = (id: string) => ({ sessionId: id }) as Client;
  const enter = (...ids: string[]) => {
    room = new TableRoom();
    room.state.look = JSON.stringify(readLook(null));
    room.broadcast = () => {};
    room.allowReconnection = (() => {}) as never;
    for (const id of ids) room.onJoin(client(id), { name: id });
  };
  const say = (id: string, type: keyof TableRoom['messages'], message?: unknown) =>
    (room.messages[type] as (from: Client, message?: unknown) => void)(client(id), message);
  const seats = () => Object.fromEntries([...room.state.members.values()].map(({ name, seat }) => [name, seat]));
  const sizes = () => [room.state.size1, room.state.size2];
  const readyAll = (...ids: string[]) => ids.forEach((id) => say(id, 'ready', true));
  afterEach(() => room.clock.stop());

  test('fills the teams evenly, and the fifth one watches', () => {
    enter('a', 'b', 'c', 'd', 'e');
    expect(seats()).toEqual({ a: 0, b: 2, c: 1, d: 3, e: -1 });
    expect(sizes()).toEqual([2, 2]);
  });

  test('starts at once for someone who is alone, on either side', () => {
    enter('a');
    say('a', 'seat', 3);
    say('a', 'start');
    expect(room.state.playing).toBe(true);
    expect(room.state.waiting).toBe(false);
    expect(seats()).toEqual({ a: 2 });
    expect(seatAt(2, [0, 1])).toEqual(WHOLE[1]);
    // Friends who come meanwhile watch until the host goes back to the lobby.
    room.onJoin(client('b'), { name: 'b' });
    say('b', 'seat', 0);
    expect(seats()).toEqual({ a: 2, b: -1 });
    say('a', 'stop');
    say('b', 'seat', 0);
    expect(sizes()).toEqual([1, 1]);
    say('a', 'start');
    expect(room.state.playing).toBe(false);
  });

  test('puts the ball back only for someone who plays alone, and keeps the score', () => {
    const inner = () => (room as unknown as { world: World }).world.state;
    enter('a');
    say('a', 'seat', 2);
    say('a', 'start');
    inner()[S.score_team_2] = 3;
    say('a', 'reset');
    // Mirrored, as they play in team 2.
    expect(inner()[S.ballX]).toBe(-createState(START_LAYOUT)[S.ballX]);
    expect(inner()[S.ballVX]).toBe(0);
    expect(inner()[S.score_team_2]).toBe(3);
    enter('a', 'b');
    readyAll('a', 'b');
    say('a', 'start');
    const before = inner().slice();
    say('a', 'reset');
    expect(inner()).toEqual(before);
  });

  test('starts only when both teams have someone, everyone is ready and the host says so', () => {
    enter('a', 'b');
    // Two in one team have nobody to play against.
    say('b', 'seat', 1);
    readyAll('a', 'b');
    say('a', 'start');
    expect(room.state.playing).toBe(false);
    say('b', 'seat', 2);
    say('a', 'start');
    expect(room.state.playing).toBe(false);
    readyAll('b');
    say('b', 'start');
    expect(room.state.playing).toBe(false);
    say('a', 'start');
    expect(room.state.playing).toBe(true);
    expect(room.state.waiting).toBe(false);
    expect(room.state.world[S.score_team_1]).toBe(0);
    say('a', 'stop');
    expect([...room.state.members.values()].map(({ ready }) => ready)).toEqual([false, false]);
  });

  test('plays one against two, where the one has all rows from either place', () => {
    enter('a', 'b', 'c');
    say('a', 'seat', 3);
    say('b', 'seat', 0);
    expect(seats()).toEqual({ a: 3, b: 0, c: 1 });
    expect(sizes()).toEqual([2, 1]);
    readyAll('a', 'b', 'c');
    say('a', 'start');
    expect(room.state.playing).toBe(true);
    expect(room.state.waiting).toBe(false);
    expect(seats()).toEqual({ a: 2, b: 0, c: 1 });
    expect(PLACES.map((place) => seatAt(place, [2, 1])!.slots)).toEqual([[0, 1], [2, 3], [0, 1, 2, 3], [0, 1, 2, 3]]);
    // The match has no place for a fourth player.
    room.onJoin(client('d'), { name: 'd' });
    say('d', 'seat', 3);
    expect(seats().d).toBe(-1);
    // Whoever leaves for good can be replaced, and the teams stay as they were.
    room.onLeave(client('c'));
    expect(sizes()).toEqual([2, 1]);
    expect(room.state.waiting).toBe(true);
    say('d', 'seat', 1);
    expect(room.state.waiting).toBe(false);
  });

  test('lets players change places and trade rows, who then have to get ready again', () => {
    enter('a', 'b', 'c');
    readyAll('a', 'b', 'c');
    for (const place of [2, 9, -1, 0.5, '1', null]) say('a', 'seat', place);
    expect(seats()).toEqual({ a: 0, b: 2, c: 1 });
    expect(room.state.members.get('a')!.ready).toBe(true);
    say('a', 'swap');
    expect(seats()).toEqual({ a: 1, b: 2, c: 0 });
    expect(['a', 'b', 'c'].map((id) => room.state.members.get(id)!.ready)).toEqual([false, true, false]);
    say('b', 'swap');
    expect(seats().b).toBe(2);
    say('a', 'seat', 3);
    expect(seats()).toEqual({ a: 3, b: 2, c: 0 });
    readyAll('a', 'c');
    say('a', 'start');
    say('a', 'seat', 1);
    say('a', 'swap');
    expect(seats()).toEqual({ a: 3, b: 2, c: 0 });
  });

  test('has one look, which the host picks outside of a match', () => {
    enter('a', 'b');
    const look = () => JSON.parse(room.state.look);
    const usual = look();
    const wanted = { ...usual, ball: 'dice', spinFoul: true, colors: [...usual.colors].reverse() };
    say('b', 'look', wanted);
    expect(look()).toEqual(usual);
    say('a', 'look', wanted);
    expect(look()).toEqual(wanted);
    say('a', 'look', { ...wanted, arena: 'castle' });
    say('a', 'ready', true);
    say('b', 'ready', true);
    say('a', 'start');
    // The match has the physics of the arena, which then stays.
    expect(room['world'].arena).toBe('castle');
    say('a', 'look', wanted);
    expect(look().arena).toBe('castle');
    say('a', 'stop');
    for (const broken of [null, 7, { colors: ['red', 'red'], ball: 'cube' }]) {
      say('a', 'look', broken);
      expect(look()).toEqual(usual);
    }
  });

  /** A match in which row 4 of team 1 turns this far, with the ball then just before the goal of team 2. */
  const spinGoal = (spinFoul: boolean, degrees: number, own = false) => {
    enter('a', 'b');
    say('a', 'look', { ...JSON.parse(room.state.look), spinFoul });
    readyAll('a', 'b');
    say('a', 'start');
    const { state } = room['world'];
    const rod = TEAM_RODS[own ? 1 : 0][3];
    const input = createInput();
    input[rod * I.size + I.hold] = 1;
    // The ball lies out of the way first.
    state[S.ballX] = toUnits(0);
    state[S.ballY] = toUnits(300);
    state[S.ballVX] = state[S.ballVY] = 0;
    const steps = Math.ceil(degrees / 1.5);
    input[rod * I.size + I.spin] = Math.round((degrees / 360 / steps) * TURN / SPIN_INPUT_SHIFT);
    for (let i = 0; i < steps + 5; i++) {
      if (i === steps) input[rod * I.size + I.spin] = 0;
      room['step'](input);
    }
    room['spins'].follow(state, 1 << rod);
    room['scorers'].follow(state, 1 << rod);
    state[S.ballX] = toUnits(FIELD_HALF_X + BALL_R + 2);
    state[S.ballY] = state[S.ballVX] = state[S.ballVY] = state[S.ballVZ] = 0;
    state[S.ballZ] = toUnits(BALL_R);
    room['step'](createInput());
    room['world'].write(room.state.world);
    return state;
  };
  const goalsOf = (id: string) => room.state.members.get(id)!.goals;

  test('takes back a goal with a full spin if the host wants that, and gives the ball to the other third row', () => {
    const state = spinGoal(true, 400);
    expect(state[S.goalTimer]).toBeGreaterThan(0);
    expect([state[S.score_team_1], state[S.score_team_2], goalsOf('a')]).toEqual([0, 0, 0]);
    expect(ballAfterFoul(room.state.world)).toBe(1);
    // Nobody can throw the ball in instead.
    say('a', 'toss');
    expect(state[S.goalTimer]).toBeGreaterThan(0);

    const browser = new World();
    browser.read(room.state.world);
    const next = random(4);
    while (state[S.goalTimer] > 0) {
      // Whatever the hands do meanwhile.
      const input = wildInput(next, SLIDE_INPUT_ONE / 4, 4000);
      room['step'](input);
      browser.step(input);
    }
    expect(browser.state).toEqual(state);
    room['world'].write(room.state.world);
    expect(ballAfterFoul(room.state.world)).toBeNull();
    const row = TEAM_RODS[1][2];
    const x = toMm(state[S.ballX]);
    expect(x).toBe(RODS[row].x - 27);
    expect(state[S.ballY]).toBe(0);
    for (let i = 0; i < 240; i++) room['step'](createInput());
    expect(toMm(state[S.ballX])).toBeCloseTo(x, 1);
    expect(figureGap(state)).toBeGreaterThan(0);
  });

  test('counts a goal without a full spin, with the rule off, and an own goal', () => {
    for (const [foul, degrees] of [[true, 300], [false, 400]] as const) {
      expect(spinGoal(foul, degrees)[S.score_team_1]).toBe(1);
      expect(goalsOf('a')).toBe(1);
    }
    expect(spinGoal(true, 400, true)[S.score_team_1]).toBe(1);
    expect(room.state.members.get('b')!.ownGoals).toBe(1);
  });

  test('waits for a player who is away, whose place a watcher may take', () => {
    enter('a', 'b', 'c', 'd', 'e');
    readyAll('a', 'b', 'c', 'd');
    say('a', 'start');
    say('e', 'seat', 2);
    expect(seats().e).toBe(-1);
    room.onDrop(client('b'));
    expect(room.state.waiting).toBe(true);
    room.onReconnect(client('b'));
    expect(room.state.waiting).toBe(false);
    room.onDrop(client('b'));
    say('e', 'seat', 2);
    expect(seats()).toEqual({ a: 0, b: -1, c: 1, d: 3, e: 2 });
    expect(room.state.waiting).toBe(false);
  });

  test('counts the goals of each player until the next match', () => {
    enter('a', 'b', 'c');
    readyAll('a', 'b', 'c');
    say('a', 'start');
    const inner = room as unknown as { world: World; step(input: TickInput): void };
    const { world } = inner;
    const goals = () => Object.fromEntries([...room.state.members.values()].map(({ name, goals, ownGoals }) => [name, [goals, ownGoals]]));
    /** The ball rolls off the attack of team 1, or the defence of team 2, into the goal of team 2. */
    const shoot = (rod: number) => {
      world.state[S.goalTimer] = 0;
      room['scorers'].forget();
      room['scorers'].follow(world.state, 1 << rod);
      world.state[S.ballX] = toUnits(FIELD_HALF_X - 5);
      world.state[S.ballY] = 0;
      world.state[S.ballZ] = toUnits(BALL_R);
      world.state[S.ballVX] = toUnits(10);
      world.state[S.ballVY] = 0;
      for (let i = 0; i < 4 && world.state[S.goalTimer] === 0; i++) inner.step(createInput());
    };
    shoot(TEAM_RODS[0][3]);
    expect(goals()).toEqual({ a: [0, 0], b: [0, 0], c: [1, 0] });
    shoot(TEAM_RODS[0][1]);
    shoot(TEAM_RODS[1][0]);
    expect(goals()).toEqual({ a: [1, 0], b: [0, 1], c: [1, 0] });
    expect(world.state[S.score_team_1]).toBe(3);
    for (let i = 0; i < 7; i++) shoot(TEAM_RODS[0][3]);
    expect(goals().c).toEqual([8, 0]);
    // The tenth goal ends the match, and nobody can throw in another ball.
    say('a', 'toss');
    say('a', 'start');
    for (let i = 0; i < 2 * GOAL_PAUSE_TICKS; i++) inner.step(createInput());
    expect(world.state[S.score_team_1]).toBe(10);
    expect(goals()).toEqual({ a: [1, 0], b: [0, 1], c: [8, 0] });
    // Only the host starts the next one, once everybody is there.
    say('b', 'start');
    room.onDrop(client('c'));
    say('a', 'start');
    expect(inner.world.state[S.score_team_1]).toBe(10);
    room.onReconnect(client('c'));
    say('a', 'start');
    expect(inner.world.state[S.score_team_1]).toBe(0);
    expect(room.state.world[S.score_team_1]).toBe(0);
    expect(room.state.playing).toBe(true);
    expect(seats()).toEqual({ a: 0, b: 2, c: 1 });
    expect(goals()).toEqual({ a: [0, 0], b: [0, 0], c: [0, 0] });
  });

  test('passes on the ping of each player, whatever a browser sends', () => {
    enter('a');
    const ping = () => room.state.members.get('a')!.ping;
    say('a', 'ping', 23.6);
    expect(ping()).toBe(24);
    for (const broken of [null, 'fast', NaN, Infinity]) say('a', 'ping', broken);
    expect(ping()).toBe(24);
    say('a', 'ping', 1e9);
    expect(ping()).toBe(9999);
    say('a', 'ping', -5);
    expect(ping()).toBe(0);
  });

  test('has a new host when the old one leaves', () => {
    enter('a', 'b');
    room.onLeave(client('a'));
    expect(room.state.host).toBe('b');
  });

  test('cleans up names', () => {
    expect(cleanName('  Ala\n  ma\u0000 kota i psa ')).toBe('Ala ma kota');
    expect(cleanName(7)).toBe('');
    enter();
    for (const id of ['a', 'b']) room.onJoin(client(id), { name: ' ' });
    expect([...room.state.members.values()].map(({ name }) => name)).toEqual(['Player 1', 'Player 2']);
  });
});
