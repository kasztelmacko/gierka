import { describe, expect, test } from 'bun:test';
import type { InputEvent } from '../src/client/input/queue.ts';
import { RodControls } from '../src/client/input/rod-controls.ts';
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
  const controls = new RodControls();
  const s: SimState = createState(SITUATIONS[situation].layout(team));
  const input = createInput();
  const recorder = new Recorder();
  recorder.begin(s);
  const tick = (...events: InputEvent[]) => {
    for (const event of events) controls.handle(event);
    input.fill(0);
    controls.sample({ team, unitsPerCount: (0.18 / 360) * SPIN_INPUT_TURN }, input);
    step(s, input);
    recorder.push(input, s);
  };
  const run = (ticks: number, ...events: InputEvent[]) => {
    for (let i = 0; i < ticks; i++) tick(...events);
  };
  const command = (slot: number, field: number) => input[TEAM_RODS[team][slot] * I.size + field];
  const rod = (slot: number, field: number) => s[rodBase(TEAM_RODS[team][slot]) + field];
  return { controls, s, recorder, tick, run, command, rod };
}

describe('picked rod', () => {
  test('starts on attack, with midfield as the previous rod', () => {
    const { controls } = setUp();
    expect(controls.held()).toEqual([
      { slot: ATTACK, selected: true, previous: false },
      { slot: MIDFIELD, selected: false, previous: true },
    ]);
  });

  test('W, S and the mouse move only the rod picked last, whichever it is', () => {
    const { tick, run, command } = setUp();
    for (const [code, slot] of [['Digit2', DEFENCE], ['Digit4', ATTACK], ['Digit1', 0]] as const) {
      run(30, up(code));
      tick(down(code), down('KeyW'), move(50));
      for (let other = 0; other < 4; other++) {
        expect(command(other, I.slide)).toBe(other === slot ? -100 : 0);
        expect(Math.sign(command(other, I.spin))).toBe(other === slot ? 1 : 0);
      }
      tick(up('KeyW'), down('KeyS'));
      expect(command(slot, I.slide)).toBe(100);
      tick(up('KeyS'));
    }
  });

  test('pressing the key of the picked rod again moves nothing', () => {
    const { controls, s, run, tick } = setUp();
    run(20, move(-30));
    run(60);
    const before = s.slice(S.rods);
    const held = controls.held();
    tick(down('Digit4'), up('Digit4'));
    run(30);
    expect(controls.held()).toEqual(held);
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

describe('changing the pick', () => {
  test('the previous rod holds its angle and takes no more of W, S or the mouse', () => {
    const { tick, run, command, rod } = setUp();
    run(20, move(-20));
    run(60);
    const angle = rod(ATTACK, R.angle);
    expect(angle).toBeLessThan(0);
    tick(down('Digit3'));
    for (let i = 0; i < 240; i++) {
      tick(move(3), down('KeyW'));
      expect(command(ATTACK, I.spin)).toBe(0);
      expect(command(ATTACK, I.slide)).toBe(0);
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

  test('movement within one tick is split at the pick', () => {
    const { tick, command } = setUp();
    tick(move(40), down('Digit3'), move(-10));
    expect(command(ATTACK, I.spin)).toBeGreaterThan(0);
    expect(command(MIDFIELD, I.spin)).toBeLessThan(0);
    tick();
    expect(command(ATTACK, I.spin)).toBe(0);
    expect(command(MIDFIELD, I.spin)).toBe(0);
  });

  test('a rod that is no longer picked or previous swings upright', () => {
    const { tick, run, rod } = setUp();
    run(20, move(-20));
    tick(down('Digit2'));
    run(240);
    expect(rod(MIDFIELD, R.angle)).toBe(0);
    expect(rod(ATTACK, R.angle)).not.toBe(0);
  });
});

describe('Shift', () => {
  test('while held, the previous rod slides and turns exactly like the picked one', () => {
    const { tick, command } = setUp();
    for (const shift of ['ShiftLeft', 'ShiftRight']) {
      tick(down(shift), down('KeyW'), move(40));
      for (const field of [I.slide, I.spin]) {
        expect(command(MIDFIELD, field)).toBe(command(ATTACK, field));
        expect(command(MIDFIELD, field)).not.toBe(0);
      }
      expect(command(DEFENCE, I.slide)).toBe(0);
      tick(up(shift), up('KeyW'));
      expect(command(MIDFIELD, I.slide)).toBe(0);
      expect(command(MIDFIELD, I.spin)).toBe(0);
    }
  });

  test('movement within one tick is split where Shift goes down and up', () => {
    const { tick, command } = setUp();
    tick(move(10), down('ShiftLeft'), move(20), up('ShiftLeft'), move(5));
    expect(command(MIDFIELD, I.spin)).toBeGreaterThan(0);
    expect(command(ATTACK, I.spin)).toBeGreaterThan(command(MIDFIELD, I.spin));
  });

  test('a shot with both rods flicked together replays exactly', () => {
    for (const team of [0, 1] as const) {
      const { s, recorder, run } = setUp(team, 1);
      run(40, down('ShiftLeft'), move(20));
      run(10, move(-200));
      run(300);
      expect(s[S.shotCount]).toBeGreaterThan(0);
      expect(runReplay(recorder.lastShot()!).matches).toBe(true);
    }
  });
});

test('release() forgets keys and movement but keeps the picked rods', () => {
  const { controls, tick, command } = setUp();
  tick(down('Digit2'));
  const held = controls.held();
  controls.handle(down('KeyW'));
  controls.handle(move(50));
  controls.release();
  tick();
  expect(command(DEFENCE, I.slide)).toBe(0);
  expect(command(DEFENCE, I.spin)).toBe(0);
  expect(controls.held()).toEqual(held);
});

describe('saved settings', () => {
  test('of earlier versions still load, without what this version dropped', () => {
    for (const scheme of ['selected', 'hands', 42]) {
      const settings = parseSettings(JSON.stringify({ scheme, team: 1, sensitivity: 0.3 }));
      expect(settings).not.toHaveProperty('scheme');
      expect(settings).toMatchObject({ team: 1, sensitivity: 0.3, rowAcceleration: false });
    }
  });

  test('that are missing or broken fall back to the defaults', () => {
    const defaults = parseSettings(null);
    expect(defaults.rowAcceleration).toBe(false);
    for (const text of ['', '{', 'null', '7', '[]', '{"sensitivity":"fast","help":null}']) {
      expect(parseSettings(text)).toEqual(defaults);
    }
  });
});
