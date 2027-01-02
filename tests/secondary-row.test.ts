import { describe, expect, test } from 'bun:test';
import type { InputEvent } from '../src/client/input/queue.ts';
import { mmPerCount } from '../src/client/input/sensitivity.ts';
import { BALL_ARM, hashState, I, R, RAD_PER_UNIT, type Team, TICK_RATE, toMm } from '../src/core/index.ts';
import { ballSpeed } from './helpers.ts';
import { DEFENCE, MIDFIELD, ATTACK, SLIDE_MM, ARRIVED, down, up, move, setUp } from './controls-helpers.ts';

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
