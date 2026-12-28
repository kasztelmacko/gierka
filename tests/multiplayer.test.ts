import { afterEach, describe, expect, test } from 'bun:test';
import type { Client } from 'colyseus';
import { createInput, I, INPUT_SIZE, S, SLIDE_INPUT_ONE, TEAM_RODS } from '../src/core/index.ts';
import { HandsInput, packStep, unpackStep } from '../src/net/hands.ts';
import { SEATS } from '../src/net/seats.ts';
import { STEPS, World } from '../src/net/world.ts';
import { Hearing } from '../src/server/hearing.ts';
import { cleanName, TableRoom } from '../src/server/room.ts';
import { random } from './helpers.ts';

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
    for (const seat of [...SEATS['1v1'], ...SEATS['2v2']]) {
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
    const seat = SEATS['1v1'][0];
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
    const seat = SEATS['1v1'][0];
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

describe('a room', () => {
  let room: TableRoom;
  const client = (id: string) => ({ sessionId: id }) as Client;
  const enter = (...ids: string[]) => {
    room = new TableRoom();
    room.broadcast = () => {};
    room.allowReconnection = (() => {}) as never;
    for (const id of ids) room.onJoin(client(id), { name: id });
  };
  const say = (id: string, type: keyof TableRoom['messages'], message?: unknown) =>
    (room.messages[type] as (from: Client, message?: unknown) => void)(client(id), message);
  const seats = () => Object.fromEntries([...room.state.members.values()].map(({ name, seat }) => [name, seat]));
  afterEach(() => room.clock.stop());

  test('gives out the seats and starts only when they are full', () => {
    enter('a');
    say('a', 'start');
    expect(room.state.playing).toBe(false);
    room.onJoin(client('b'), { name: 'b' });
    room.onJoin(client('c'), { name: 'c' });
    expect(seats()).toEqual({ a: 0, b: 1, c: -1 });
    say('b', 'start');
    expect(room.state.playing).toBe(false);
    say('a', 'start');
    expect(room.state.playing).toBe(true);
    expect(room.state.world[S.score_team_1]).toBe(0);
  });

  test('keeps the teams when the mode changes', () => {
    enter('a', 'b', 'c', 'd');
    say('b', 'mode', '2v2');
    expect(room.state.mode).toBe('1v1');
    say('a', 'mode', '2v2');
    expect(seats()).toEqual({ a: 0, b: 2, c: 1, d: 3 });
    say('a', 'mode', '1v1');
    expect(seats()).toEqual({ a: 0, b: 1, c: -1, d: -1 });
  });

  test('lets players change to a free seat, but not in a match', () => {
    enter('a', 'b');
    say('a', 'mode', '2v2');
    for (const seat of [2, 9, -1, 0.5, '1', null]) say('a', 'seat', seat);
    expect(seats()).toEqual({ a: 0, b: 2 });
    say('a', 'seat', 3);
    expect(seats()).toEqual({ a: 3, b: 2 });
  });

  test('waits for a player who is away, whose seat a watcher may take', () => {
    enter('a', 'b', 'c');
    say('a', 'start');
    say('c', 'seat', 1);
    expect(seats()).toEqual({ a: 0, b: 1, c: -1 });
    room.onDrop(client('b'));
    expect(room.state.waiting).toBe(true);
    room.onReconnect(client('b'));
    expect(room.state.waiting).toBe(false);
    room.onDrop(client('b'));
    say('c', 'seat', 1);
    expect(seats()).toEqual({ a: 0, b: -1, c: 1 });
    expect(room.state.waiting).toBe(false);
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
