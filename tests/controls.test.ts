import { describe, expect, test } from 'bun:test';
import { angleToTravel } from '../src/client/input/foot-travel.ts';
import type { InputEvent } from '../src/client/input/queue.ts';
import { RodControls } from '../src/client/input/rod-controls.ts';
import { mmPerCount } from '../src/client/input/sensitivity.ts';
import { type Action, DEFAULT_KEYS, KEY_GROUPS, keyName, readKeys, rebind, refusal } from '../src/client/settings/keybinds.ts';
import { ACCENTS, COLOR_LIST, contrast, LOOK, mostContrast, ROW_COLORS } from '../src/net/palette.ts';
import { DEFAULT_PRESETS, readPresets, withRow } from '../src/client/settings/presets.ts';
import { DEFAULT_ROW_COLORS } from '../src/client/settings/row-colors.ts';
import { parseSettings, writeSettings } from '../src/client/settings/settings.ts';
import {
  BALL_ARM,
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
  TICK_RATE,
  toMm,
} from '../src/core/index.ts';
import { DEFAULT_TEAM_COLORS, freeBallColor, TEAM_COLORS } from '../src/net/look.ts';
import { ballSpeed } from './helpers.ts';

const DEFENCE = 1;
const MIDFIELD = 2;
const PICK = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
const ATTACK = 3;
const SLIDE_MM = 0.25;
/** The foot has caught up with the hand after this many ticks. */
const ARRIVED = 480;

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

describe('primary rod', () => {
  test('starts on attack, with midfield as the secondary rod', () => {
    const { controls } = setUp();
    expect(controls.held()).toEqual([
      { slot: ATTACK, primary: true },
      { slot: MIDFIELD, primary: false },
    ]);
  });

  test('the mouse moves only the rod picked last, whichever it is', () => {
    const { tick, run, command } = setUp();
    for (const [code, slot] of [['Digit2', DEFENCE], ['Digit4', ATTACK], ['Digit1', 0]] as const) {
      run(ARRIVED, up(code));
      tick(down(code), move(50, -20));
      for (let other = 0; other < 4; other++) {
        expect(Math.sign(command(other, I.slide))).toBe(other === slot ? -1 : 0);
        expect(Math.sign(command(other, I.spin))).toBe(other === slot ? 1 : 0);
      }
      tick(move(0, 40));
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
    slide.run(ARRIVED);
    turn.run(ARRIVED);
    const slideMm = Math.abs(toMm(slide.rod(ATTACK, R.y)) - slideBefore);
    const travel = (angle: number) => angleToTravel(angle * RAD_PER_UNIT);
    const ballMm = Math.abs(travel(turn.rod(ATTACK, R.angle)) - travel(turnBefore));
    expect(slideMm).toBeCloseTo(SLIDE_MM, 3);
    expect(ballMm).toBeCloseTo(slideMm, 2);
  });

  test('a small mouse move slides the rod a small distance', () => {
    const { tick, run, rod } = setUp();
    const before = toMm(rod(ATTACK, R.y));
    tick(move(0, -1));
    run(ARRIVED);
    expect(before - toMm(rod(ATTACK, R.y))).toBeCloseTo(SLIDE_MM, 3);
    expect(SLIDE_MM).toBeLessThan(SLIDE_MAX);
  });

  test('a fast mouse move keeps sliding until the rod has covered that distance', () => {
    const { tick, run, rod } = setUp();
    const before = toMm(rod(ATTACK, R.y));
    tick(move(0, -20));
    expect(before - toMm(rod(ATTACK, R.y))).toBeLessThan(20 * SLIDE_MM);
    run(ARRIVED);
    expect(before - toMm(rod(ATTACK, R.y))).toBeCloseTo(20 * SLIDE_MM, 3);
  });

  test('pressing the key of the picked rod again moves nothing', () => {
    const { controls, s, run, tick } = setUp();
    run(20, move(-30));
    run(ARRIVED);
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
  test('the rod that was primary holds its place and takes no more of the mouse', () => {
    const { tick, run, command, rod } = setUp();
    run(20, move(-20, -8));
    run(ARRIVED);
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

  test('in mid-flick the rod that was primary ends where the mouse had put it, without turning back', () => {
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
    const { tick, run, command } = setUp();
    tick(move(40, -8), down('Digit3'), move(-10, 8));
    expect(command(ATTACK, I.spin)).toBeGreaterThan(0);
    expect(command(ATTACK, I.slide)).toBeLessThan(0);
    expect(command(MIDFIELD, I.spin)).toBeLessThan(0);
    expect(command(MIDFIELD, I.slide)).toBeGreaterThan(0);
    run(ARRIVED);
    expect(command(ATTACK, I.spin)).toBe(0);
    expect(command(MIDFIELD, I.spin)).toBe(0);
  });

  test('a rod that is no longer primary or secondary keeps its angle', () => {
    const { tick, run, rod } = setUp();
    run(20, move(-20));
    run(ARRIVED);
    const tilted = rod(ATTACK, R.angle);
    tick(down('Digit2'));
    run(240);
    expect(rod(ATTACK, R.angle)).toBe(tilted);
    expect(rod(MIDFIELD, R.angle)).not.toBe(tilted);
  });
});

describe('presets', () => {
  const hands = (primary: number, secondary: number) => [
    { slot: primary, primary: true },
    { slot: secondary, primary: false },
  ];

  test('Q takes rows 1 and 2 and E rows 4 and 3, whatever was held before', () => {
    for (const first of PICK) {
      for (const second of PICK) {
        const { controls, tick } = setUp();
        tick(down(first), down(second), down('KeyQ'));
        expect(controls.held()).toEqual(hands(0, DEFENCE));
        tick(down(first), down(second), down('KeyE'));
        expect(controls.held()).toEqual(hands(ATTACK, MIDFIELD));
      }
    }
  });

  test('the mouse moves the primary row and the keyboard the secondary', () => {
    const { tick, command } = setUp();
    tick(down('KeyQ'), down('KeyS'), move(0, -20));
    expect(command(0, I.slide)).toBeLessThan(0);
    expect(command(DEFENCE, I.slide)).toBeGreaterThan(0);
    expect(command(MIDFIELD, I.slide)).toBe(0);
    expect(command(ATTACK, I.slide)).toBe(0);
  });

  test('a number key after a preset works as always', () => {
    const { controls, tick } = setUp();
    tick(down('KeyQ'), down('Digit3'));
    expect(controls.held()).toEqual(hands(MIDFIELD, 0));
  });

  test('a flick goes on if its row stays the secondary, and does not jump to another row', () => {
    const { tick, command } = setUp(0, 300);
    tick(down('KeyD'));
    tick(down('KeyE'));
    expect(command(MIDFIELD, I.spin)).toBeGreaterThan(0);
    tick(down('KeyQ'));
    expect(command(DEFENCE, I.spin)).toBe(0);
  });

  test('take the rows and the keys that the player chose', () => {
    const { controls, tick } = setUp();
    controls.setPresets([{ primary: DEFENCE, secondary: ATTACK }, { primary: MIDFIELD, secondary: 0 }]);
    controls.setKeys(rebind(DEFAULT_KEYS, 'presetTwo', 'Space'));
    tick(down('KeyQ'));
    expect(controls.held()).toEqual(hands(DEFENCE, ATTACK));
    tick(down('KeyE'));
    expect(controls.held()).toEqual(hands(DEFENCE, ATTACK));
    tick(down('Space'));
    expect(controls.held()).toEqual(hands(MIDFIELD, 0));
  });

  test('never have the same row twice', () => {
    const pair = { primary: 0, secondary: 1 };
    expect(withRow(pair, 'primary', 3)).toEqual({ primary: 3, secondary: 1 });
    expect(withRow(pair, 'primary', 1)).toEqual({ primary: 1, secondary: 0 });
    expect(withRow(pair, 'secondary', 0)).toEqual({ primary: 1, secondary: 0 });
    expect(withRow(pair, 'secondary', 1)).toEqual(pair);
  });

  test('are saved, and broken ones go back to the default', () => {
    const presets = [{ primary: 2, secondary: 0 }, { primary: 1, secondary: 3 }] as const;
    expect(parseSettings(writeSettings({ ...parseSettings(null), presets })).presets).toEqual(presets);
    expect(readPresets([{ primary: 2, secondary: 2 }, presets[1]])).toEqual([DEFAULT_PRESETS[0], presets[1]]);
    for (const broken of [null, 'red', {}, [], [{ primary: 4, secondary: 1 }], [{ primary: '1', secondary: 2 }, null]]) {
      expect(readPresets(broken)).toEqual(DEFAULT_PRESETS);
    }
  });

  test('with a teammate only the preset of the own rows works', () => {
    const { controls, tick } = setUp();
    controls.setSlots([0, 1]);
    tick(down('KeyQ'));
    expect(controls.held()).toEqual(hands(0, DEFENCE));
    tick(down('KeyE'));
    expect(controls.held()).toEqual(hands(0, DEFENCE));
    controls.setSlots([2, 3]);
    tick(down('Digit3'), down('KeyQ'));
    expect(controls.held()).toEqual(hands(MIDFIELD, ATTACK));
    tick(down('KeyE'));
    expect(controls.held()).toEqual(hands(ATTACK, MIDFIELD));
  });
});

describe('secondary rod', () => {
  test('W and S slide only the secondary rod, and it stops when the key is let go', () => {
    for (const team of [0, 1] as const) {
      const { tick, run, command, rod } = setUp(team);
      const upwards = team === 0 ? -1 : 1;
      tick(down('KeyW'));
      expect(Math.sign(command(MIDFIELD, I.slide))).toBe(upwards);
      expect(command(ATTACK, I.slide)).toBe(0);
      run(23);
      tick(up('KeyW'));
      run(60);
      const y = toMm(rod(MIDFIELD, R.y)) * upwards;
      // A tap of 50 ms places the foot by about its own width.
      expect(y).toBeGreaterThan(10);
      expect(y).toBeLessThan(25);
      run(60);
      expect(toMm(rod(MIDFIELD, R.y)) * upwards).toBeCloseTo(y, 0);
      tick(down('KeyS'));
      expect(Math.sign(command(MIDFIELD, I.slide))).toBe(-upwards);
    }
  });

  test('a slide starts and stops softly, and a long one stops within half a ball', () => {
    const { tick, run, rod } = setUp(0, 300);
    tick(down('Digit2'), down('Digit3'));
    run(50);
    const speeds: number[] = [];
    const slide = (ticks: number, event: InputEvent) => {
      for (let i = 0; i < ticks; i++) {
        const from = toMm(rod(DEFENCE, R.y));
        tick(...(i === 0 ? [event] : []));
        speeds.push(Math.abs(toMm(rod(DEFENCE, R.y)) - from));
      }
    };
    slide(120, down('KeyW'));
    const y = toMm(rod(DEFENCE, R.y));
    slide(120, up('KeyW'));
    expect(Math.abs(toMm(rod(DEFENCE, R.y)) - y)).toBeLessThan(17.5);
    // In m/s: no jump to a speed, and none back to a stop.
    const jumps = speeds.slice(1).map((speed, i) => (Math.abs(speed - speeds[i]) * TICK_RATE) / 1000);
    expect(Math.max(...jumps)).toBeLessThan(0.5);
    expect(speeds.at(-1)).toBe(0);
  });

  test('a row that is no longer secondary ends its slide, and the next one does not take it over', () => {
    const { tick, run, rod } = setUp(0, 300);
    tick(down('KeyW'));
    run(40);
    tick(up('KeyW'), down('KeyQ'));
    run(ARRIVED);
    const y = rod(MIDFIELD, R.y);
    expect(toMm(y)).toBeLessThan(-15);
    expect(rod(DEFENCE, R.y)).toBe(0);
    run(50);
    expect(rod(MIDFIELD, R.y)).toBe(y);
  });

  test('both rods move at once in opposite directions', () => {
    const { run, tick, rod } = setUp();
    tick(down('KeyW'));
    run(60, move(0, 5));
    expect(rod(MIDFIELD, R.y)).toBeLessThan(0);
    expect(rod(ATTACK, R.y)).toBeGreaterThan(0);
  });

  test('Shift slides slowly and evenly, on its own or pressed during a slide', () => {
    for (const shift of ['ShiftLeft', 'ShiftRight']) {
      const { tick, run, rod } = setUp();
      const slid = (ticks: number) => {
        const from = toMm(rod(MIDFIELD, R.y));
        run(ticks);
        return from - toMm(rod(MIDFIELD, R.y));
      };
      tick(down(shift));
      expect(slid(48)).toBe(0);
      tick(down('KeyW'));
      run(120);
      // 0.1 m/s for 50 ms.
      expect(slid(TICK_RATE / 20)).toBeCloseTo(5, 1);
      tick(up(shift));
      expect(slid(TICK_RATE / 20)).toBeGreaterThan(10);
      tick(down(shift));
      run(120);
      expect(slid(TICK_RATE / 20)).toBeCloseTo(5, 1);
    }
  });

  const lean = (angle: number) => (angle * RAD_PER_UNIT * 180) / Math.PI;

  test('keeps the angle the mouse gave it while it slides', () => {
    const { tick, run, rod } = setUp(0, 300);
    tick(down('Digit3'));
    run(20, move(-20));
    run(ARRIVED);
    const angle = rod(MIDFIELD, R.angle);
    tick(down('Digit4'), down('KeyW'));
    run(100);
    expect(angle).toBeLessThan(0);
    expect(rod(MIDFIELD, R.angle)).toBe(angle);
  });

  test('a tap flicks the rod and leaves it there, right for D and left for A', () => {
    for (const team of [0, 1] as const) {
      for (const [code, right] of [['KeyD', 1], ['KeyA', -1]] as const) {
        const { tick, run, rod } = setUp(team, 300);
        const way = right * (team === 0 ? 1 : -1);
        // 75 ms.
        tick(down(code));
        run(35);
        tick(up(code));
        run(10);
        const angle = rod(MIDFIELD, R.angle);
        expect(way * lean(angle)).toBeGreaterThan(20);
        expect(way * lean(angle)).toBeLessThan(40);
        run(ARRIVED);
        expect(rod(MIDFIELD, R.angle)).toBe(angle);
        expect(rod(ATTACK, R.angle)).toBe(0);
      }
    }
  });

  test('the shortest tap tilts the rod only a little, right after a pick too', () => {
    const { tick, run, rod } = setUp(0, 300);
    tick(down('KeyQ'));
    tick(down('KeyA'));
    // 50 ms.
    run(23);
    tick(up('KeyA'));
    run(50);
    expect(lean(rod(DEFENCE, R.angle))).toBeLessThan(-5);
    expect(lean(rod(DEFENCE, R.angle))).toBeGreaterThan(-15);
  });

  test('with Shift a tap tilts by a few degrees and holding goes on smoothly, and the leg stays there', () => {
    for (const team of [0, 1] as const) {
      for (const [code, right] of [['KeyD', 1], ['KeyA', -1]] as const) {
        const { tick, run, rod } = setUp(team, 300);
        const way = right * (team === 0 ? 1 : -1);
        const tilt = () => way * lean(rod(MIDFIELD, R.angle));
        // 80 ms.
        tick(down('ShiftLeft'), down(code));
        run(38);
        tick(up(code), up('ShiftLeft'));
        run(ARRIVED);
        const tapped = tilt();
        expect(tapped).toBeGreaterThan(1);
        expect(tapped).toBeLessThan(4);
        run(ARRIVED);
        expect(tilt()).toBe(tapped);

        tick(down('ShiftLeft'), down(code));
        let [last, step] = [tilt(), 0];
        for (let i = 0; i < TICK_RATE / 2; i++) {
          tick();
          step = Math.max(step, tilt() - last);
          expect(tilt()).toBeGreaterThanOrEqual(last);
          last = tilt();
        }
        // Never faster than 0.15 m/s at the foot.
        expect(step).toBeLessThan(0.4);
        expect(last).toBeGreaterThan(30);
        tick(up(code), up('ShiftLeft'));
        run(ARRIVED);
        const held = tilt();
        run(ARRIVED);
        expect(tilt()).toBe(held);
        expect(rod(ATTACK, R.angle)).toBe(0);
      }
    }
  });

  test('a tilt goes around as often as the key is held for, without a jump', () => {
    for (const team of [0, 1] as const) {
      for (const [code, right] of [['KeyD', 1], ['KeyA', -1]] as const) {
        const { tick, run, rod } = setUp(team, 300);
        const way = right * (team === 0 ? 1 : -1);
        tick(down('ShiftLeft'), down(code));
        run(TICK_RATE / 2);
        let last = way * lean(rod(MIDFIELD, R.angle));
        let turned = 0;
        // The stored angle is wrapped back within two turns, so this goes past that.
        for (let i = 0; i < 9 * TICK_RATE; i++) {
          tick();
          const now = way * lean(rod(MIDFIELD, R.angle));
          const step = (((now - last) % 360) + 360) % 360;
          expect(step).toBeGreaterThan(0.1);
          expect(step).toBeLessThan(0.4);
          turned += step;
          last = now;
        }
        expect(turned).toBeGreaterThan(3 * 360);
      }
    }
  });

  test('Shift pressed or let go while A or D is held switches between tilt and flick', () => {
    for (const team of [0, 1] as const) {
      for (const [code, right] of [['KeyD', 1], ['KeyA', -1]] as const) {
        const { tick, run, rod } = setUp(team, 300);
        const way = right * (team === 0 ? 1 : -1);
        /** Speed at the height of the ball, in m/s. */
        const speed = () => (way * rod(MIDFIELD, R.spin) * RAD_PER_UNIT * BALL_ARM * TICK_RATE) / 1000;
        tick(down('ShiftLeft'), down(code));
        run(TICK_RATE / 2);
        expect(speed()).toBeCloseTo(0.15, 1);
        tick(up('ShiftLeft'));
        run(TICK_RATE / 10);
        expect(speed()).toBeCloseTo(1, 1);
        tick(down('ShiftLeft'));
        run(5);
        expect(speed()).toBeGreaterThan(0);
        expect(speed()).toBeLessThan(0.16);
        run(TICK_RATE / 2);
        expect(speed()).toBeCloseTo(0.15, 1);
        tick(up('ShiftLeft'));
        run(TICK_RATE / 10);
        expect(speed()).toBeCloseTo(1, 1);
      }
    }
  });

  test('holding A or D turns the rod all the way around, slower once the hand is tired, and it stays where it is let go', () => {
    for (const team of [0, 1] as const) {
      for (const [code, right] of [['KeyD', 1], ['KeyA', -1]] as const) {
        for (const extra of [0, 30, 60, 90]) {
          const { tick, run, rod } = setUp(team, 300);
          const way = right * (team === 0 ? 1 : -1);
          tick(down(code));
          run(40);
          let last = way * lean(rod(MIDFIELD, R.angle));
          let turned = 0;
          for (let i = 0; i < 2.5 * TICK_RATE + extra; i++) {
            tick();
            const now = way * lean(rod(MIDFIELD, R.angle));
            const step = (((now - last) % 360) + 360) % 360;
            // 1 m/s at the height of the ball for the first turns, without a stop at 70 degrees, and then down to 0.2 m/s.
            expect(step).toBeGreaterThan(turned < 560 ? 1.5 : 0.3);
            expect(step).toBeLessThan(i > 1.3 * TICK_RATE ? 0.6 : 2.5);
            turned += step;
            last = now;
          }
          expect(turned).toBeGreaterThan(1.5 * 360);
          tick(up(code));
          run(10);
          const angle = rod(MIDFIELD, R.angle);
          run(ARRIVED);
          expect(rod(MIDFIELD, R.angle)).toBe(angle);
        }
      }
    }
  });

  /** Taps D with these ticks down and up, and gives the turn of each tap in degrees. */
  const taps = ({ tick, run, rod }: ReturnType<typeof setUp>, count: number, held: number, pause: number) =>
    Array.from({ length: count }, () => {
      const from = lean(rod(MIDFIELD, R.angle));
      tick(down('KeyD'));
      run(held - 1);
      tick(up('KeyD'));
      run(pause - 1);
      return (((lean(rod(MIDFIELD, R.angle)) - from) % 360) + 360) % 360;
    });

  test('tapping D over and over makes the flicks weak, and a rest brings them back', () => {
    const game = setUp(0, 300);
    // 75 ms down and 75 ms up, as fast as a hand clicks.
    const turns = taps(game, 24, 36, 36);
    const full = turns[0];
    for (const turn of turns.slice(0, 8)) expect(Math.abs(turn - full)).toBeLessThan(2);
    for (const turn of turns.slice(18)) expect(turn).toBeLessThan(full * 0.35);
    // Another row is moved by the same hand.
    game.tick(down('Digit3'));
    game.tick(down('Digit4'));
    expect(taps(game, 1, 36, 36)[0]).toBeLessThan(full * 0.35);
    game.run(2.2 * TICK_RATE);
    expect(Math.abs(taps(game, 1, 36, 36)[0] - full)).toBeLessThan(2);
  });

  test('two flicks a second never get weaker', () => {
    const turns = taps(setUp(0, 300), 30, 36, TICK_RATE / 2 - 36);
    for (const turn of turns) expect(Math.abs(turn - turns[0])).toBeLessThan(3);
  });

  test('quick A and D to and fro never tire the hand, nor make the flicks weaker', () => {
    for (const held of [10, 36, 96, 130]) {
      const { controls, tick, run, rod } = setUp(0, 300);
      const swings: number[] = [];
      for (let i = 0; i < 60; i++) {
        const code = i % 2 ? 'KeyA' : 'KeyD';
        const from = rod(MIDFIELD, R.angle);
        tick(down(code));
        run(held - 1);
        tick(up(code));
        expect(controls.strength.keys).toBe(1);
        swings.push(Math.abs(rod(MIDFIELD, R.angle) - from) * RAD_PER_UNIT);
      }
      expect(Math.abs(swings[58] - swings[2])).toBeLessThan(0.1);
    }
  });

  test('a single flick is free, and a tired hand also rests during flicks to and fro', () => {
    const { controls, tick, run } = setUp(0, 300);
    tick(down('KeyD'));
    run(TICK_RATE / 4);
    tick(up('KeyD'));
    expect(controls.strength.keys).toBe(1);
    tick(down('KeyD'));
    run(1.5 * TICK_RATE);
    tick(up('KeyD'));
    const before = controls.strength.keys;
    expect(before).toBeLessThan(0.1);
    for (let i = 0; i < 20; i++) {
      const code = i % 2 ? 'KeyD' : 'KeyA';
      tick(down(code));
      run(47);
      tick(up(code));
    }
    expect(controls.strength.keys - before).toBeGreaterThan(0.45);
  });

  test('many tiny taps one way tire the hand too', () => {
    const game = setUp(0, 300);
    taps(game, 40, 10, 50);
    expect(game.controls.strength.keys).toBeLessThan(0.1);
  });

  /** Counts per tick for a hand this fast, in m/s, that move the foot as far as at sensitivity 0.5. */
  const counts = (dpi: number, speed: number) => ((dpi * 39.37 * speed) / TICK_RATE) * (mmPerCount(0.5) / SLIDE_MM);
  /** Moves the mouse like this in every tick, and gives the full turns of the primary rod. */
  const spin = ({ tick, rod }: ReturnType<typeof setUp>, ticks: number, dx: (i: number) => number) => {
    let turns = 0;
    let last = lean(rod(ATTACK, R.angle));
    for (let i = 0; i < ticks; i++) {
      tick(move(dx(i)));
      const now = lean(rod(ATTACK, R.angle));
      turns += (now - last) / 360 - Math.round((now - last) / 360);
      last = now;
    }
    return turns;
  };

  test('spinning with the mouse tires its hand after less than two turns, whatever the DPI', () => {
    for (const dpi of [800, 3200, 16000, 64000]) {
      for (const team of [0, 1] as const) {
        const game = setUp(team, 300);
        const first = Math.abs(spin(game, TICK_RATE, () => counts(dpi, 0.5)));
        expect(first).toBeGreaterThan(1.5);
        expect(first).toBeLessThan(3.5);
        expect(game.controls.strength.mouse).toBeLessThan(0.1);
        expect(game.controls.strength.keys).toBe(1);
        // 0.2 m/s is about half a turn a second.
        expect(Math.abs(spin(game, TICK_RATE, () => counts(dpi, 0.5)))).toBeLessThan(0.7);
        // The row stops with the hand, and another row does not help.
        expect(Math.abs(spin(game, TICK_RATE / 2, () => 0))).toBeLessThan(0.1);
        game.tick(down('Digit3'));
        game.tick(down('Digit4'));
        expect(Math.abs(spin(game, TICK_RATE / 4, () => counts(dpi, 0.5)))).toBeLessThan(1.2);
        spin(game, 4.5 * TICK_RATE, () => 0);
        expect(game.controls.strength.mouse).toBe(1);
      }
    }
  });

  test('the hand on the mouse rests after every spin, wherever the row stops and however slowly', () => {
    let tilted = 0;
    let upright = 0;
    for (let end = 0; end < 120; end++) {
      const game = setUp((end % 2) as Team, 300);
      spin(game, TICK_RATE / 2, () => 20);
      // The hand slows down first. What is left at the end can be too little to turn the row.
      spin(game, 120 + end * 2, (i) => (i % 4 === 0 ? 1 + (end % 3) : 0));
      // The foot arrives where the hand is.
      spin(game, TICK_RATE / 4, () => 0);
      const before = game.controls.strength.mouse;
      expect(before).toBeLessThan(0.5);
      spin(game, TICK_RATE / 4, () => 0);
      // A quarter of a second out of the four that a full rest takes.
      expect(game.controls.strength.mouse - before).toBeCloseTo(0.25 / 4, 6);
      const angle = Math.abs(lean(game.rod(ATTACK, R.angle))) % 360;
      if (Math.min(angle, 360 - angle) < 15) upright++;
      else tilted++;
    }
    expect(upright).toBeGreaterThan(0);
    expect(tilted).toBeGreaterThan(0);
  });

  test('swipe after swipe with the mouse is one long spin', () => {
    for (const dpi of [1600, 16000]) {
      const game = setUp(0, 300);
      const swipes = () => Math.abs(spin(game, 4 * TICK_RATE, (i) => (i % 192 < 48 ? counts(dpi, 0.5) : 0)));
      swipes();
      expect(swipes()).toBeLessThan(6);
      expect(game.controls.strength.mouse).toBeLessThan(0.2);
    }
  });

  test('shots and dribbling with the mouse never tire its hand', () => {
    const game = setUp(0, 300);
    // 4 cm to and fro at 0.5 m/s, and a hard shot of half a turn every half second, wound up before.
    spin(game, 10 * TICK_RATE, (i) => counts(800, Math.floor(i / 38) % 2 ? -0.5 : 0.5));
    expect(game.controls.strength.mouse).toBe(1);
    spin(game, 10 * TICK_RATE, (i) => (i % 240 < 20 ? counts(800, -1) : i % 240 < 40 ? counts(800, 1) : 0));
    expect(game.controls.strength.mouse).toBe(1);
  });

  test('tilting with Shift does not tire the hand', () => {
    const { controls, tick, run } = setUp(0, 300);
    tick(down('ShiftLeft'), down('KeyD'));
    run(2 * TICK_RATE);
    expect(controls.strength.keys).toBe(1);
  });

  test('the newest key wins', () => {
    const { tick, run, command } = setUp(0, 300);
    tick(down('KeyA'));
    run(100);
    expect(command(MIDFIELD, I.spin)).toBeLessThan(0);
    tick(down('KeyD'));
    run(200);
    expect(command(MIDFIELD, I.spin)).toBeGreaterThan(0);
    tick(up('KeyD'));
    run(200);
    expect(command(MIDFIELD, I.spin)).toBeLessThan(0);
  });

  test('the mouse takes over a flicked rod, and the rod it leaves does not move', () => {
    const { tick, run, rod } = setUp(0, 300);
    tick(down('KeyA'));
    run(54);
    tick(down('Digit3'));
    run(20);
    const angle = rod(MIDFIELD, R.angle);
    expect(lean(angle)).toBeLessThan(-60);
    run(240);
    expect(rod(MIDFIELD, R.angle)).toBe(angle);
    expect(rod(ATTACK, R.angle)).toBe(0);
  });

  test('a rod stops when the keys are forgotten', () => {
    const { controls, tick, run, rod } = setUp(0, 300);
    tick(down('KeyD'));
    run(60);
    controls.release();
    run(10);
    const angle = rod(MIDFIELD, R.angle);
    run(ARRIVED);
    expect(rod(MIDFIELD, R.angle)).toBe(angle);
  });

  /** Top ball speed in m/s of a shot with the midfield, and the state after it. */
  const shot = (team: Team, ahead: number, windUp: boolean) => {
    const { s, tick, run } = setUp(team, (team === 0 ? 1 : -1) * (ahead - 75));
    run(200);
    if (windUp) tick(down('KeyA'));
    run(36);
    // A tap of 75 ms, or twice that from the other side.
    tick(up('KeyA'), down('KeyD'));
    let top = 0;
    for (let i = 0; i < 200; i++) {
      if (i === (windUp ? 71 : 35)) tick(up('KeyD'));
      else tick();
      top = Math.max(top, (ballSpeed(s) * TICK_RATE) / 1000);
    }
    return { s, top };
  };

  test('a flick shoots at about 1 m/s, wound up or not', () => {
    for (const team of [0, 1] as const) {
      for (const ahead of [27, 35, 45]) {
        for (const windUp of [false, true]) {
          const { top } = shot(team, ahead, windUp);
          expect(top).toBeGreaterThan(0.95);
          expect(top).toBeLessThan(1.1);
        }
      }
    }
  });

  test('a flicked shot repeats exactly', () => {
    for (const team of [0, 1] as const) {
      expect(hashState(shot(team, 27, true).s)).toBe(hashState(shot(team, 27, true).s));
    }
  });

  test('play with both rods repeats exactly', () => {
    const play = () => {
      const { s, tick, run } = setUp(0, -35);
      tick(down('KeyW'));
      run(40, move(20, 3));
      tick(down('ShiftLeft'), up('KeyW'), down('KeyS'));
      run(200, move(-2));
      return hashState(s);
    };
    expect(play()).toBe(play());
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
        JSON.stringify({ scheme, team: 1, rowAcceleration: true, mouseDpi: 1600 }),
      );
      expect(settings).not.toHaveProperty('team');
      expect(settings).not.toHaveProperty('scheme');
      expect(settings).not.toHaveProperty('rowAcceleration');
      expect(settings).not.toHaveProperty('graphics');
      expect(settings).not.toHaveProperty('mouseRaw');
      expect(settings).not.toHaveProperty('mouseDpi');
      expect(settings).toMatchObject({
        mouseSensitivity: 0.5,
        playerHeight: 180,
        colors: [...DEFAULT_TEAM_COLORS],
      });
    }
  });

  test('sensitivity 0.5 is 0.15 mm per count, and 0.25 more doubles it anywhere on the slider', () => {
    for (const from of [0, 0.25, 0.5, 0.75]) {
      expect(mmPerCount(from)).toBeCloseTo(0.15 * 2 ** (4 * from - 2), 6);
    }
  });

  test('keep the sensitivity from 0 to 1', () => {
    expect(parseSettings('{"mouseSensitivity":99}').mouseSensitivity).toBe(1);
    expect(parseSettings('{"mouseSensitivity":-1}').mouseSensitivity).toBe(0);
  });

  test('keep the height of the player within what people at a table have', () => {
    expect(parseSettings('{"playerHeight":999}').playerHeight).toBe(210);
    expect(parseSettings('{"playerHeight":0}').playerHeight).toBe(150);
    expect(parseSettings('{"playerHeight":172.4}').playerHeight).toBe(172);
    expect(parseSettings('{"playerHeight":null}').playerHeight).toBe(180);
  });

  test('that are missing or broken fall back to the defaults', () => {
    const defaults = parseSettings(null);
    expect(defaults.mouseSensitivity).toBe(0.5);
    expect(defaults.colors).toEqual([...DEFAULT_TEAM_COLORS]);
    for (const text of ['', '{', 'null', '7', '[]', '{"mouseSensitivity":null}']) {
      expect(parseSettings(text)).toEqual(defaults);
    }
  });

  /** Saved by this version, apart from some values. */
  const read = (change: object) =>
    parseSettings(JSON.stringify({ ...JSON.parse(writeSettings(parseSettings(null))), ...change }));
  const [first, second] = DEFAULT_TEAM_COLORS;

  test('keep two different palette colors and replace any others with the defaults', () => {
    expect(read({ colors: [second, first] }).colors).toEqual([second, first]);
    for (const colors of [[first, first], [first, LOOK.light], [LOOK.dark, second], [first, '#17181b'], ['red', second], [first], 'red']) {
      expect(read({ colors }).colors as string[]).toEqual([first, second]);
    }
  });

  test('keep two different row colors and replace any others with the defaults', () => {
    const [orange, cyan, lime] = ROW_COLORS.map(({ hex }) => hex);
    expect(parseSettings(null).rowColors).toEqual(DEFAULT_ROW_COLORS);
    expect(read({ rowColors: [lime, orange] }).rowColors).toEqual([lime, orange]);
    // The row colors have their own list, so a change of the team colors leaves them alone.
    expect(read({ rowColors: [cyan, lime], palette: '#17181b' }).rowColors).toEqual([cyan, lime]);
    for (const rowColors of [[lime, lime], [lime, first], [lime], 'red', null]) {
      expect(read({ rowColors }).rowColors).toEqual(DEFAULT_ROW_COLORS);
    }
  });

  test('go back to the default colors when the palette has changed, and keep the rest', () => {
    const free = COLOR_LIST.find(({ hex }) => hex !== first && hex !== second)!.hex;
    const old = { colors: [second, first], ballColor: free, name: 'Ala', ball: 'dice' };
    for (const palette of [undefined, '#17181b']) {
      expect(read({ ...old, palette })).toEqual({ ...parseSettings(null), name: 'Ala', ball: 'dice' });
    }
    expect(read(old)).toMatchObject(old);
  });
});

describe('keys of the player', () => {
  const ACTIONS = Object.keys(DEFAULT_KEYS) as Action[];
  const listed = KEY_GROUPS.flatMap(({ keys }) => keys);

  test('the menu has every action once, and only Esc as fixed', () => {
    const own = listed.flatMap((key) => ('action' in key ? [key.action] : []));
    expect(own.toSorted()).toEqual(ACTIONS.toSorted());
    const fixed = listed.flatMap((key) => ('code' in key ? [key.code] : []));
    expect(fixed.toSorted()).toEqual(['Escape']);
  });

  test('a new key does the work and the old one no longer does', () => {
    const { controls, tick, run, command } = setUp(0, 300);
    let keys = rebind(DEFAULT_KEYS, 'up', 'ArrowUp');
    keys = rebind(keys, 'right', 'ArrowRight');
    keys = rebind(keys, 'slow', 'Space');
    keys = rebind(keys, 'goalkeeper', 'KeyZ');
    controls.setKeys(keys);
    tick(down('KeyW'), down('KeyD'), down('Digit1'));
    expect(command(MIDFIELD, I.slide)).toBe(0);
    expect(command(MIDFIELD, I.spin)).toBe(0);
    expect(controls.held()[0].slot).toBe(ATTACK);
    tick(down('ArrowUp'), down('ArrowRight'));
    run(60);
    const [slide, spin] = [command(MIDFIELD, I.slide), command(MIDFIELD, I.spin)];
    expect(slide).toBeLessThan(0);
    expect(spin).toBeGreaterThan(0);
    tick(down('Space'));
    expect(command(MIDFIELD, I.slide)).toBeGreaterThan(slide);
    expect(command(MIDFIELD, I.spin)).toBeLessThan(spin);
    tick(down('KeyZ'));
    expect(controls.held()[0].slot).toBe(0);
  });

  test('a key that is taken changes places with the old one', () => {
    const keys = rebind(DEFAULT_KEYS, 'up', 'KeyO');
    expect(keys).toEqual({ ...DEFAULT_KEYS, up: 'KeyO', toss: 'KeyW' });
    expect(rebind(DEFAULT_KEYS, 'up', 'KeyW')).toEqual(DEFAULT_KEYS);
    expect(rebind(DEFAULT_KEYS, 'up', 'ShiftRight')).toEqual({ ...DEFAULT_KEYS, up: 'ShiftLeft', slow: 'KeyW' });
    // Ctrl keeps this one apart from the others.
    expect(rebind(DEFAULT_KEYS, 'meter', 'KeyR')).toEqual({ ...DEFAULT_KEYS, meter: 'KeyR' });
  });

  test('keys that are fixed or belong to the browser are refused', () => {
    for (const code of ['Escape', 'ControlLeft', 'AltLeft', 'MetaLeft', 'CapsLock', 'F5', 'F11', '']) {
      expect(refusal('up', code)).not.toBeNull();
      expect(rebind(DEFAULT_KEYS, 'up', code)).toBe(DEFAULT_KEYS);
    }
    for (const code of ['KeyW', 'KeyT', 'KeyN', 'Tab', 'Digit1']) expect(refusal('meter', code)).not.toBeNull();
  });

  test('are saved, and broken ones never leave two actions on one key', () => {
    const swapped = rebind(rebind(rebind(DEFAULT_KEYS, 'up', 'KeyS'), 'toss', 'Tab'), 'left', 'Digit4');
    const settings = { ...parseSettings(null), keys: swapped };
    expect(parseSettings(writeSettings(settings)).keys).toEqual(swapped);
    expect(readKeys({ up: 'F5', down: 7, dance: 'KeyZ' })).toEqual(DEFAULT_KEYS);
    for (const broken of [{ up: 'KeyX', down: 'KeyX' }, { up: 'KeyS' }, 'red', null, [], { left: 'KeyD', toss: 'KeyD' }]) {
      const { meter, ...rest } = readKeys(broken);
      expect(new Set(Object.values(rest)).size).toBe(ACTIONS.length - 1);
    }
  });

  test('saved on R and T move to O and P once, but not those that the player picked', () => {
    const old = (change: object) => parseSettings(JSON.stringify({ keys: { ...DEFAULT_KEYS, toss: 'KeyR', reset: 'KeyT', ...change } })).keys;
    expect(old({})).toEqual(DEFAULT_KEYS);
    expect(old({ toss: 'KeyG' })).toEqual({ ...DEFAULT_KEYS, toss: 'KeyG' });
    // O has another use already.
    expect(old({ presetOne: 'KeyO' })).toEqual({ ...DEFAULT_KEYS, presetOne: 'KeyO', toss: 'KeyR' });
    // Whoever picks R again keeps it.
    const again = { ...parseSettings(null), keys: rebind(DEFAULT_KEYS, 'toss', 'KeyR') };
    expect(parseSettings(writeSettings(again)).keys.toss).toBe('KeyR');
  });

  test('have short names', () => {
    expect(['KeyW', 'Digit4', 'Numpad4', 'Space', 'PageUp'].map(keyName)).toEqual(['W', '4', 'Num 4', 'Space', 'PgUp']);
  });
});

describe('ball settings', () => {
  const read = (saved: object) => parseSettings(JSON.stringify(saved));

  test('keep a known design and fall back to checkers', () => {
    expect(read({ ball: 'dice' }).ball).toBe('dice');
    expect(read({ ball: 'cube' }).ball).toBe('checkers');
    expect(read({}).ball).toBe('checkers');
  });

  test('never have the colour of a team, nor the dice that of the ball behind them', () => {
    const teams = [COLOR_LIST[0].hex, ACCENTS[1]];
    for (const { hex } of COLOR_LIST) {
      const plain = freeBallColor('plain', hex, teams);
      if (teams.includes(hex)) expect(teams).not.toContain(plain);
      else expect(plain).toBe(hex);
      expect([...DEFAULT_TEAM_COLORS, LOOK.light]).not.toContain(
        freeBallColor('dice', hex, DEFAULT_TEAM_COLORS),
      );
    }
    expect(COLOR_LIST.map(({ hex }) => hex)).toContain(freeBallColor('plain', '#17181b', teams));
  });
});

describe('the palette', () => {
  test('gives players at least four different colours written as #rrggbb', () => {
    for (const { hex } of COLOR_LIST) expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
    const different = new Set(COLOR_LIST.map(({ hex }) => hex.toLowerCase())).size;
    expect(different).toBe(COLOR_LIST.length);
    expect(different).toBeGreaterThanOrEqual(4);
  });

  test('has row colors that look like no team color and not like each other', () => {
    ROW_COLORS.forEach(({ hex }, i) => {
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
      for (const other of COLOR_LIST) {
        // A clear light yellow cannot be further from neon yellow without looking like the table.
        const yellows = hex === '#ffff0a' && other.hex === '#f9e46a';
        expect(contrast(hex, other.hex)).toBeGreaterThan(yellows ? 0.09 : 0.14);
      }
      for (const other of ROW_COLORS.slice(i + 1)) expect(contrast(hex, other.hex)).toBeGreaterThan(0.14);
    });
  });

  test('has team colors that do not look like each other', () => {
    const teams = TEAM_COLORS.map(({ hex }) => hex);
    expect(teams.length).toBe(27);
    teams.forEach((hex, i) => {
      for (const other of teams.slice(i + 1)) expect(contrast(hex, other)).toBeGreaterThan(0.08);
    });
  });

  test('gives the teams the accents with the most contrast by default', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(1, 2);
    expect(mostContrast(['#ff0000', '#ee1111', '#ffffff'], '#00aa00')).toEqual(['#ff0000', '#ffffff']);
    expect(DEFAULT_TEAM_COLORS).not.toContain(LOOK.light);
    expect(DEFAULT_TEAM_COLORS).not.toContain(LOOK.dark);
  });

  test('is the only place where the game has colours, apart from the scenery of the arenas', async () => {
    const files = [...new Bun.Glob('**/*.{ts,css,html}').scanSync('src/client')];
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      if (/^table[\\/]comic[\\/]/.test(file)) continue;
      const text = await Bun.file(`src/client/${file}`).text();
      // White light (0xffffff) is no paint.
      const found = text.match(/#[0-9a-f]{3,8}\b(?=['";\s)])|\brgba?\(|\bhsla?\(|0x(?!ffffff)[0-9a-f]{6}\b/gi);
      expect({ file, found }).toEqual({ file, found: null });
    }
  });
});
