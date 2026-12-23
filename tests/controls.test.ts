import { describe, expect, test } from 'bun:test';
import type { InputEvent } from '../src/client/input/queue.ts';
import { TwoHands } from '../src/client/input/two-hands.ts';
import { parseSettings } from '../src/client/settings.ts';
import {
  createInput,
  createState,
  I,
  R,
  Recorder,
  rodBase,
  runReplay,
  S,
  SITUATIONS,
  type SimState,
  SPIN_INPUT_TURN,
  step,
  type Team,
  TEAM_RODS,
} from '../src/core/index.ts';

const DEFENCE = 1;
const MIDFIELD = 2;
const ATTACK = 3;

const down = (code: string): InputEvent => ({ t: 0, type: 'key', code, down: true });
const up = (code: string): InputEvent => ({ t: 0, type: 'key', code, down: false });
const move = (dx: number): InputEvent => ({ t: 0, type: 'move', dx });

/** The controls wired to a simulation, one call of tick() per simulated tick. */
function setUp(team: Team = 0, situation = 3) {
  const hands = new TwoHands();
  const s: SimState = createState(SITUATIONS[situation].layout(team));
  const input = createInput();
  const recorder = new Recorder();
  recorder.begin(s);
  const tick = (...events: InputEvent[]) => {
    for (const event of events) hands.handle(event);
    input.fill(0);
    hands.sample({ team, unitsPerCount: (0.18 / 360) * SPIN_INPUT_TURN }, input);
    step(s, input);
    recorder.push(input, s);
  };
  const run = (ticks: number, ...events: InputEvent[]) => {
    for (let i = 0; i < ticks; i++) tick(...events);
  };
  const command = (slot: number, field: number) => input[TEAM_RODS[team][slot] * I.size + field];
  const rod = (slot: number, field: number) => s[rodBase(TEAM_RODS[team][slot]) + field];
  const selected = () => hands.held().filter((h) => h.selected);
  return { hands, s, recorder, tick, run, command, rod, selected };
}

describe('selected rod', () => {
  test('mouse movement alone turns it, and only it', () => {
    const { tick, command } = setUp();
    tick(move(50));
    expect(command(ATTACK, I.spin)).toBeGreaterThan(0);
    for (const slot of [0, DEFENCE, MIDFIELD]) expect(command(slot, I.spin)).toBe(0);
  });

  test('is always exactly one: the rod whose key was pressed last, with either hand', () => {
    const { tick, selected } = setUp();
    for (const [code, slot, hand] of [
      ['Digit2', DEFENCE, 'left'],
      ['KeyC', MIDFIELD, 'right'],
      ['Digit1', 0, 'left'],
      ['KeyV', ATTACK, 'right'],
    ] as const) {
      tick(down(code));
      expect(selected()).toEqual([expect.objectContaining({ slot, hand })]);
    }
    tick(down('Digit3'), down('KeyV'));
    expect(selected()).toEqual([expect.objectContaining({ slot: ATTACK, hand: 'right' })]);
  });

  test('pressing the key of a rod already held selects it without moving any rod', () => {
    const { hands, s, tick, run, selected } = setUp();
    run(20, move(-30));
    run(60);
    const before = s.slice(S.rods);
    const slots = hands.held().map((h) => h.slot);
    tick(down('Digit3'), up('Digit3'));
    run(30);
    expect(selected()[0].slot).toBe(MIDFIELD);
    expect(hands.held().map((h) => h.slot)).toEqual(slots);
    expect(s.slice(S.rods)).toEqual(before);
  });

  test('taking the rod of the other hand swaps the hands and keeps both rods still', () => {
    const { hands, s, run, tick } = setUp();
    run(20, move(-30));
    run(60);
    const before = s.slice(S.rods);
    tick(down('Digit4'));
    run(30);
    expect(hands.held()).toEqual([
      expect.objectContaining({ hand: 'left', slot: ATTACK, selected: true }),
      expect.objectContaining({ hand: 'right', slot: MIDFIELD, selected: false }),
    ]);
    expect(s.slice(S.rods)).toEqual(before);
  });

  test('turns the same way from the player’s side for both teams', () => {
    for (const team of [0, 1] as const) {
      const { run, rod } = setUp(team);
      run(20, move(20));
      expect(Math.sign(rod(ATTACK, R.angle))).toBe(team === 0 ? 1 : -1);
    }
  });
});

describe('changing the selection', () => {
  test('the previous rod holds its angle and takes no more of the mouse', () => {
    const { tick, run, command, rod } = setUp();
    run(20, move(-20));
    run(60);
    const angle = rod(ATTACK, R.angle);
    expect(angle).toBeLessThan(0);
    tick(down('Digit3'));
    for (let i = 0; i < 240; i++) {
      tick(move(3));
      expect(command(ATTACK, I.spin)).toBe(0);
      expect(rod(ATTACK, R.angle)).toBe(angle);
    }
    expect(rod(MIDFIELD, R.angle)).toBeGreaterThan(0);
  });

  test('in mid-flick the previous rod ends where the mouse had put it, without turning back', () => {
    const switched = setUp();
    const stayed = setUp();
    for (const { run } of [switched, stayed]) run(3, move(100));
    switched.tick(down('Digit3'));
    stayed.tick();
    for (let i = 0; i < 120; i++) {
      switched.tick(move(-10));
      stayed.tick();
      expect(switched.rod(ATTACK, R.angle)).toBe(stayed.rod(ATTACK, R.angle));
    }
  });

  test('movement within one tick is split at the key press', () => {
    const { tick, command } = setUp();
    tick(move(40), down('Digit3'), move(-10));
    expect(command(ATTACK, I.spin)).toBeGreaterThan(0);
    expect(command(MIDFIELD, I.spin)).toBeLessThan(0);
    tick();
    expect(command(ATTACK, I.spin)).toBe(0);
    expect(command(MIDFIELD, I.spin)).toBe(0);
  });

  test('a rod that leaves the hand swings upright', () => {
    const { tick, run, rod } = setUp();
    run(20, move(-20));
    tick(down('KeyX'));
    run(240);
    expect(rod(ATTACK, R.angle)).toBe(0);
  });
});

describe('hands', () => {
  test('each slides its own rod, whichever rod is selected', () => {
    const { tick, command } = setUp();
    for (const code of ['Digit3', 'KeyV']) {
      tick(down(code), down('KeyW'), down('KeyD'));
      expect(command(MIDFIELD, I.slide)).toBe(-100);
      expect(command(ATTACK, I.slide)).toBe(100);
      tick(up('KeyW'), up('KeyD'));
      expect(command(MIDFIELD, I.slide)).toBe(0);
      expect(command(ATTACK, I.slide)).toBe(0);
    }
  });

  test('release() forgets keys and movement but keeps the rods and the selection', () => {
    const { hands, tick, command } = setUp();
    tick(down('Digit2'));
    const held = hands.held();
    hands.handle(down('KeyW'));
    hands.handle(move(50));
    hands.release();
    tick();
    expect(command(DEFENCE, I.slide)).toBe(0);
    expect(command(DEFENCE, I.spin)).toBe(0);
    expect(hands.held()).toEqual(held);
  });

  test('attack can be lifted out of the way of a midfield shot, which then replays exactly', () => {
    for (const team of [0, 1] as const) {
      const { s, recorder, tick, run } = setUp(team, 1);
      run(50, move(10));
      run(20);
      tick(down('Digit3'));
      run(40, move(-5));
      run(10, move(60));
      run(300);
      expect(s[team === 0 ? S.scoreBlack : S.scoreGreen]).toBe(1);
      expect(runReplay(recorder.lastShot()!).matches).toBe(true);
    }
  });
});

describe('saved settings', () => {
  test('of the version with two schemes still load, without the scheme', () => {
    for (const scheme of ['selected', 'hands', 42]) {
      const settings = parseSettings(JSON.stringify({ scheme, team: 1, sensitivity: 0.3 }));
      expect(settings).not.toHaveProperty('scheme');
      expect(settings).toMatchObject({ team: 1, sensitivity: 0.3, opponent: 'still' });
    }
  });

  test('that are missing or broken fall back to the defaults', () => {
    const defaults = parseSettings(null);
    for (const text of ['', '{', 'null', '7', '[]', '{"sensitivity":"fast","help":null}']) {
      expect(parseSettings(text)).toEqual(defaults);
    }
  });
});
