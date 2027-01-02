import { describe, expect, test } from 'bun:test';
import { createInput, createState, I, S, SLIDE_INPUT_ONE, START_LAYOUT, TEAM_RODS } from '../src/core/index.ts';
import { bestOf, verdict } from '../src/client/field/verdict.ts';
import { HandsInput, packStep, unpackStep } from '../src/net/hands.ts';
import { PLACES, seatAt, WHOLE } from '../src/net/seats.ts';
import { STEPS, World } from '../src/net/world.ts';
import { Hearing } from '../src/server/hearing.ts';
import { anyInput, random } from './helpers.ts';

describe('messages with the hands', () => {
  test('bring the own rows and nothing else', () => {
    const next = random(1);
    for (const seat of [...WHOLE, ...PLACES.map((place) => seatAt(place, [2, 2])!)]) {
      const message = new HandsInput();
      const sent = Array.from({ length: STEPS }, () => anyInput(next));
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
          const input = anyInput(next, SLIDE_INPUT_ONE / 4, 4000);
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
      const input = anyInput(next, SLIDE_INPUT_ONE / 6, 3000);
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

test('the best player has the most goals after taking off own goals, and has won if that is equal', () => {
  const player = (seat: number, goals: number, ownGoals = 0) => ({ seat, goals, ownGoals });
  expect(bestOf([player(0, 5), player(2, 7)], 0)?.seat).toBe(2);
  expect(bestOf([player(0, 5), player(2, 7, 3)], 0)?.seat).toBe(0);
  expect(bestOf([player(0, 4), player(3, 4)], 1)?.seat).toBe(3);
});
