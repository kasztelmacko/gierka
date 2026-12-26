import { describe, expect, test } from 'bun:test';
import { angleToTravel } from '../src/client/input/foot-travel.ts';
import { type InputEvent, InputQueue } from '../src/client/input/queue.ts';
import { FINE_SHARE, RodControls } from '../src/client/input/rod-controls.ts';
import { DEFAULT_TEAM_COLORS, parseSettings } from '../src/client/settings.ts';
import {
  createInput,
  createState,
  hashState,
  I,
  R,
  RAD_PER_UNIT,
  rodBase,
  S,
  SLIDE_MAX,
  type SimState,
  step,
  type Team,
  TEAM_RODS,
  toMm,
} from '../src/core/index.ts';

const DEFENCE = 1;
const MIDFIELD = 2;
const ATTACK = 3;
const SLIDE_MM = 0.25;

const down = (code: string): InputEvent => ({ t: 0, type: 'key', code, down: true });
const up = (code: string): InputEvent => ({ t: 0, type: 'key', code, down: false });
const move = (dx: number, dy = 0): InputEvent => ({ t: 0, type: 'move', dx, dy });

/** The controls wired to a simulation, one call of tick() per simulated tick. */
function setUp(team: Team = 0, ballX = 0) {
  const controls = new RodControls();
  const s: SimState = createState({ ball: [ballX, 0] });
  const input = createInput();
  const tick = (...events: InputEvent[]) => {
    for (const event of events) controls.handle(event);
    input.fill(0);
    controls.sample(
      {
        team,
        mmPerCount: SLIDE_MM,
        state: s,
      },
      input,
    );
    step(s, input);
  };
  const run = (ticks: number, ...events: InputEvent[]) => {
    for (let i = 0; i < ticks; i++) tick(...events);
  };
  const command = (slot: number, field: number) => input[TEAM_RODS[team][slot] * I.size + field];
  const rod = (slot: number, field: number) => s[rodBase(TEAM_RODS[team][slot]) + field];
  return { controls, s, tick, run, command, rod };
}

describe('control button', () => {
  test('the foot goes a third as far, sliding and turning, and Shift still moves both rods', () => {
    const travel = (fine: boolean) => {
      const { run, rod } = setUp(0, 255);
      run(1, down('ShiftLeft'));
      const before = [ATTACK, MIDFIELD].map((slot) => angleToTravel(rod(slot, R.angle) * RAD_PER_UNIT));
      run(20, { t: 0, type: 'move', dx: -3, dy: 3, fine });
      return [ATTACK, MIDFIELD].flatMap((slot, i) => [
        toMm(rod(slot, R.y)),
        angleToTravel(rod(slot, R.angle) * RAD_PER_UNIT) - before[i],
      ]);
    };
    const usual = travel(false);
    travel(true).forEach((mm, i) => {
      expect(Math.abs(usual[i])).toBeGreaterThan(10);
      expect(mm / usual[i]).toBeCloseTo(FINE_SHARE, 2);
    });
  });

  test('only movement made while it is held is fine, without a jump at the change', () => {
    const queue = new InputQueue();
    const sample = (t: number, buttons: number) =>
      ({ timeStamp: t, movementX: 6, movementY: 0, buttons }) as PointerEvent;
    for (let i = 0; i < 60; i++) {
      const own = sample(1000 + i * 8, i >= 20 && i < 40 ? 1 : 0);
      // Browsers deliver samples both ways: with coalesced ones and without.
      queue.addMove(i % 2 === 0 ? own : ({ ...own, getCoalescedEvents: () => [own] }) as PointerEvent);
    }
    let usual = 0;
    let fine = 0;
    for (let t = 1002; t <= 1600; t += 2) {
      let step = 0;
      for (const event of queue.take(t)) {
        if (event.type !== 'move') continue;
        step += event.dx;
        if (event.fine) fine += event.dx;
        else usual += event.dx;
      }
      expect(step).toBeLessThan(1.6);
    }
    expect(fine).toBeCloseTo(120, 6);
    expect(usual).toBeCloseTo(240, 6);
  });
});

describe('picked rod', () => {
  test('starts on attack, with midfield as the previous rod', () => {
    const { controls } = setUp();
    expect(controls.held()).toEqual([
      { slot: ATTACK, selected: true, previous: false },
      { slot: MIDFIELD, selected: false, previous: true },
    ]);
  });

  test('the mouse moves only the rod picked last, whichever it is', () => {
    const { tick, run, command } = setUp();
    for (const [code, slot] of [['Digit2', DEFENCE], ['Digit4', ATTACK], ['Digit1', 0]] as const) {
      run(30, up(code));
      tick(down(code), move(50, -20));
      for (let other = 0; other < 4; other++) {
        expect(Math.sign(command(other, I.slide))).toBe(other === slot ? -1 : 0);
        expect(Math.sign(command(other, I.spin))).toBe(other === slot ? 1 : 0);
      }
      tick(move(0, 20));
      expect(command(slot, I.slide)).toBeGreaterThan(0);
    }
  });

  test('the same mouse count moves the ball the same distance up and sideways', () => {
    const slide = setUp();
    const turn = setUp();
    const slideBefore = toMm(slide.rod(ATTACK, R.y));
    const turnBefore = turn.rod(ATTACK, R.angle);
    slide.tick(move(0, -1));
    turn.tick(move(1, 0));
    const slideMm = Math.abs(toMm(slide.rod(ATTACK, R.y)) - slideBefore);
    const travel = (angle: number) => angleToTravel(angle * RAD_PER_UNIT);
    const ballMm = Math.abs(travel(turn.rod(ATTACK, R.angle)) - travel(turnBefore));
    expect(slideMm).toBeCloseTo(SLIDE_MM, 3);
    expect(ballMm).toBeCloseTo(slideMm, 2);
  });

  test('a small mouse move slides the rod a small distance', () => {
    const { tick, rod } = setUp();
    const before = toMm(rod(ATTACK, R.y));
    tick(move(0, -1));
    expect(before - toMm(rod(ATTACK, R.y))).toBeCloseTo(SLIDE_MM, 3);
    expect(SLIDE_MM).toBeLessThan(SLIDE_MAX);
  });

  test('a fast mouse move keeps sliding until the rod has covered that distance', () => {
    const { tick, rod } = setUp();
    const before = toMm(rod(ATTACK, R.y));
    tick(move(0, -20));
    expect(before - toMm(rod(ATTACK, R.y))).toBeCloseTo(20 * SLIDE_MM, 3);
    expect(20 * SLIDE_MM).toBeLessThan(SLIDE_MAX);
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

  test('turns and slides the same way from the player’s side for both teams', () => {
    for (const team of [0, 1] as const) {
      const { run, rod } = setUp(team);
      run(20, move(20, -8));
      expect(Math.sign(rod(ATTACK, R.angle))).toBe(team === 0 ? 1 : -1);
      expect(Math.sign(rod(ATTACK, R.y))).toBe(team === 0 ? -1 : 1);
    }
  });
});

describe('changing the pick', () => {
  test('the previous rod holds its place and takes no more of the mouse', () => {
    const { tick, run, command, rod } = setUp();
    run(20, move(-20, -8));
    run(60);
    const angle = rod(ATTACK, R.angle);
    const y = rod(ATTACK, R.y);
    expect(angle).toBeLessThan(0);
    tick(down('Digit3'));
    for (let i = 0; i < 240; i++) {
      tick(move(3, -2));
      expect(command(ATTACK, I.spin)).toBe(0);
      expect(command(ATTACK, I.slide)).toBe(0);
      expect(rod(ATTACK, R.angle)).toBe(angle);
      expect(rod(ATTACK, R.y)).toBe(y);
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
    tick(move(40, -8), down('Digit3'), move(-10, 8));
    expect(command(ATTACK, I.spin)).toBeGreaterThan(0);
    expect(command(ATTACK, I.slide)).toBeLessThan(0);
    expect(command(MIDFIELD, I.spin)).toBeLessThan(0);
    expect(command(MIDFIELD, I.slide)).toBeGreaterThan(0);
    tick();
    expect(command(ATTACK, I.spin)).toBe(0);
    expect(command(MIDFIELD, I.spin)).toBe(0);
  });

  test('a rod that is no longer picked or previous keeps its angle', () => {
    const { tick, run, rod } = setUp();
    run(20, move(-20));
    const tilted = rod(ATTACK, R.angle);
    tick(down('Digit2'));
    run(240);
    expect(rod(ATTACK, R.angle)).toBe(tilted);
    expect(rod(MIDFIELD, R.angle)).not.toBe(tilted);
  });
});

describe('Shift', () => {
  test('while held, the previous rod slides and turns exactly like the picked one', () => {
    const { tick, command } = setUp();
    for (const shift of ['ShiftLeft', 'ShiftRight']) {
      tick(down(shift), move(40, -8));
      for (const field of [I.slide, I.spin]) {
        expect(command(MIDFIELD, field)).toBe(command(ATTACK, field));
        expect(command(MIDFIELD, field)).not.toBe(0);
      }
      expect(command(DEFENCE, I.slide)).toBe(0);
      tick(up(shift));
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

  test('a shot with both rods flicked together repeats exactly', () => {
    for (const team of [0, 1] as const) {
      const play = () => {
        // The ball lies in front of the midfield.
        const run = setUp(team, team === 0 ? -35 : 35);
        run.run(8, down('ShiftLeft'), move(20));
        run.run(10, move(200));
        run.run(300);
        return run.s;
      };
      const first = play();
      const second = play();
      expect(first[S.shotCount]).toBeGreaterThan(0);
      expect(hashState(second)).toBe(hashState(first));
    }
  });
});

test('release() forgets keys and movement but keeps the picked rods', () => {
  const { controls, tick, command } = setUp();
  tick(down('Digit2'));
  const held = controls.held();
  controls.handle(move(50, -20));
  controls.release();
  tick();
  expect(command(DEFENCE, I.slide)).toBe(0);
  expect(command(DEFENCE, I.spin)).toBe(0);
  expect(controls.held()).toEqual(held);
});

describe('saved settings', () => {
  test('of earlier versions still load, without what this version dropped', () => {
    for (const scheme of ['selected', 'hands', 42]) {
      const settings = parseSettings(
        JSON.stringify({ scheme, team: 1, rowAcceleration: true }),
      );
      expect(settings).not.toHaveProperty('scheme');
      expect(settings).not.toHaveProperty('rowAcceleration');
      expect(settings).not.toHaveProperty('graphics');
      expect(settings).not.toHaveProperty('mouseRaw');
      expect(settings).not.toHaveProperty('mouseDpi');
      expect(settings).toMatchObject({
        team: 1,
        sensitivity: 0.15,
        colors: DEFAULT_TEAM_COLORS,
      });
    }
  });

  test('an older mouseMm value still loads as sensitivity', () => {
    expect(parseSettings(JSON.stringify({ mouseMm: 0.3 })).sensitivity).toBe(0.3);
  });

  test('that are missing or broken fall back to the defaults', () => {
    const defaults = parseSettings(null);
    expect(defaults.sensitivity).toBe(0.15);
    expect(defaults.colors).toEqual(DEFAULT_TEAM_COLORS);
    for (const text of ['', '{', 'null', '7', '[]', '{"sensitivity":"fast","help":null}']) {
      expect(parseSettings(text)).toEqual(defaults);
    }
  });

  test('keep palette colors and replace any other color with the default', () => {
    const colors = (saved: unknown) => parseSettings(JSON.stringify({ colors: saved })).colors;
    expect(colors(['#881b34', '#06d6a0'])).toEqual(['#881b34', '#06d6a0']);
    expect(colors(['#17181b', '#7df02a'])).toEqual(DEFAULT_TEAM_COLORS);
    expect(colors(['red', '#06d6a0'])).toEqual([DEFAULT_TEAM_COLORS[0], '#06d6a0']);
    expect(colors(['#881b34'])).toEqual(['#881b34', DEFAULT_TEAM_COLORS[1]]);
  });

  test('never give both teams the same color', () => {
    const [first, second] = DEFAULT_TEAM_COLORS;
    for (const saved of [['#06d6a0', '#06d6a0'], [second, '#7df02a'], ['#17181b', first]]) {
      expect(parseSettings(JSON.stringify({ colors: saved })).colors).toEqual(DEFAULT_TEAM_COLORS);
    }
  });
});
