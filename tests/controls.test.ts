import { describe, expect, test } from 'bun:test';
import { angleToTravel } from '../src/client/input/foot-travel.ts';
import type { InputEvent } from '../src/client/input/queue.ts';
import { RodControls } from '../src/client/input/rod-controls.ts';
import { mmPerCount } from '../src/client/input/sensitivity.ts';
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
  TICK_RATE,
  toMm,
} from '../src/core/index.ts';

const DEFENCE = 1;
const MIDFIELD = 2;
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
  test('the previous rod holds its place and takes no more of the mouse', () => {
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

  test('a rod that is no longer picked or previous keeps its angle', () => {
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

describe('keyboard rod', () => {
  const lean = (angle: number) => (angle * RAD_PER_UNIT * 180) / Math.PI;

  test('W and S slide only the rod picked before, and it stops when the key is let go', () => {
    for (const team of [0, 1] as const) {
      const { tick, run, command, rod } = setUp(team);
      const upwards = team === 0 ? -1 : 1;
      tick(down('KeyW'));
      expect(Math.sign(command(MIDFIELD, I.slide))).toBe(upwards);
      expect(command(ATTACK, I.slide)).toBe(0);
      run(23);
      tick(up('KeyW'));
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

  test('both rods move at once in opposite directions', () => {
    const { run, tick, rod } = setUp();
    tick(down('KeyW'));
    run(60, move(0, 5));
    expect(rod(MIDFIELD, R.y)).toBeLessThan(0);
    expect(rod(ATTACK, R.y)).toBeGreaterThan(0);
  });

  test('a tap flicks fully and comes back upright, right for D and left for A', () => {
    for (const team of [0, 1] as const) {
      for (const [code, right] of [['KeyD', 1], ['KeyA', -1]] as const) {
        const { tick, run, rod } = setUp(team, 300);
        const way = right * (team === 0 ? 1 : -1);
        tick(down(code), up(code));
        let furthest = 0;
        for (let i = 0; i < 480; i++) {
          tick();
          furthest = Math.max(furthest, way * lean(rod(MIDFIELD, R.angle)));
        }
        expect(furthest).toBeCloseTo(70, 0);
        expect(lean(rod(MIDFIELD, R.angle))).toBeCloseTo(0, 1);
        expect(rod(ATTACK, R.angle)).toBe(0);
        run(1);
      }
    }
  });

  test('stays up while the key is held, and the newest key wins', () => {
    const { tick, run, rod } = setUp(0, 300);
    tick(down('KeyA'));
    run(240);
    expect(lean(rod(MIDFIELD, R.angle))).toBeCloseTo(-70, 0);
    tick(down('KeyD'));
    run(60);
    expect(lean(rod(MIDFIELD, R.angle))).toBeCloseTo(70, 0);
    tick(up('KeyD'));
    run(60);
    expect(lean(rod(MIDFIELD, R.angle))).toBeCloseTo(-70, 0);
  });

  test('the mouse takes over a flicked rod, and the rod it leaves does not move', () => {
    const { tick, run, rod } = setUp(0, 300);
    tick(down('KeyA'));
    run(240);
    tick(down('Digit3'));
    run(240);
    expect(lean(rod(MIDFIELD, R.angle))).toBeCloseTo(-70, 0);
    expect(rod(ATTACK, R.angle)).toBe(0);
  });

  test('a flicked rod that is no longer picked still comes back upright', () => {
    const { tick, run, rod } = setUp(0, 300);
    tick(down('KeyD'));
    run(60);
    tick(down('Digit2'));
    run(480);
    expect(lean(rod(MIDFIELD, R.angle))).toBeCloseTo(0, 1);
    expect(rod(MIDFIELD, R.spin)).toBe(0);
  });

  /** Ball speed in m/s after a shot with the midfield. */
  const shot = (windUp: boolean, team: Team = 0) => {
    const { s, tick, run } = setUp(team, team === 0 ? -48 : 48);
    if (windUp) tick(down('KeyA'));
    run(120);
    tick(down('KeyD'));
    run(60);
    return { s, speed: (toMm(s[S.shotSpeed]) * TICK_RATE) / 1000 };
  };

  test('winding up shoots harder, but never past the limit of a flick', () => {
    const plain = shot(false).speed;
    const wound = shot(true).speed;
    expect(plain).toBeGreaterThan(1.5);
    expect(wound).toBeGreaterThan(plain);
    expect(wound).toBeLessThan(4.5);
  });

  test('a flicked shot repeats exactly', () => {
    for (const team of [0, 1] as const) {
      expect(hashState(shot(true, team).s)).toBe(hashState(shot(true, team).s));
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
        JSON.stringify({ scheme, team: 1, rowAcceleration: true, mouseDpi: 1600 }),
      );
      expect(settings).not.toHaveProperty('scheme');
      expect(settings).not.toHaveProperty('rowAcceleration');
      expect(settings).not.toHaveProperty('graphics');
      expect(settings).not.toHaveProperty('mouseRaw');
      expect(settings).not.toHaveProperty('mouseDpi');
      expect(settings).toMatchObject({
        team: 1,
        mouseSensitivity: 0.5,
        colors: DEFAULT_TEAM_COLORS,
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

  test('that are missing or broken fall back to the defaults', () => {
    const defaults = parseSettings(null);
    expect(defaults.mouseSensitivity).toBe(0.5);
    expect(defaults.colors).toEqual(DEFAULT_TEAM_COLORS);
    for (const text of ['', '{', 'null', '7', '[]', '{"mouseSensitivity":null}']) {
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
