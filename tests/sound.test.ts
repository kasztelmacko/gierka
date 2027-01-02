import { expect, test } from 'bun:test';
import { createInput, createState, I, RAD_PER_UNIT, RODS, S, SPIN_INPUT_SHIFT, step, TICK_RATE, toMm, toUnits } from '../src/core/index.ts';
import { ECHOES, echoWave, HIT_RECIPES, hitWave, rollWave, SPEEDS, SURFACES, VARIANTS } from '../src/client/sound/ball-waves.ts';
import { COUNTDOWN_NOTES, type CountdownBeat, countdownWave, netWave } from '../src/client/sound/effect-waves.ts';
import { type BallHit, HitFinder } from '../src/client/sound/hit-finder.ts';
import { CountdownCue, GoalCue } from '../src/client/sound/match-cues.ts';
import { parseSettings, writeSettings } from '../src/client/settings/settings.ts';

const perTick = (metres: number) => toUnits((metres * 1000) / TICK_RATE);

/** Plays this many steps, and gives the sounds. */
function listen(state: Int32Array, ticks: number, finder?: HitFinder, sounds: BallHit[] = [], input = createInput()): BallHit[] {
  const listening = finder ?? new HitFinder((sound) => sounds.push(sound));
  for (let i = 0; i < ticks; i++) {
    listening.before(state);
    step(state, input);
    listening.after(state);
  }
  return sounds;
}

/** A ball that rolls along the halfway line to the side wall at 2 m/s. */
function towardsWall(): Int32Array {
  const state = createState({ ball: [0, 200] });
  state[S.ballVY] = perTick(2);
  return state;
}

test('a ball that hits a wall is heard once, as hard as it hit', () => {
  const walls = listen(towardsWall(), TICK_RATE / 4).filter(({ surface }) => surface === 'wall');
  expect(walls.length).toBe(1);
  expect(walls[0].speed).toBeGreaterThan(2);
  expect(walls[0].speed).toBeLessThan(4);
});

test('a post and the crossbar are heard as such, and the wall further away is not', () => {
  /** A ball that flies at the goal line from this far across and this high, in mm. */
  const shot = (y: number, z: number) => {
    const state = createState({ ball: [540, y] });
    state[S.ballZ] = toUnits(z);
    state[S.ballVX] = perTick(4);
    return listen(state, TICK_RATE / 20).filter(({ surface }) => surface === 'post' || surface === 'wall').map(({ surface }) => surface);
  };
  for (const side of [1, -1]) {
    expect(shot(side * 95, 18)[0]).toBe('post');
    expect(shot(side * 135, 18)[0]).toBe('post');
    expect(shot(side * 150, 18)[0]).toBe('wall');
  }
  expect(shot(0, 90)[0]).toBe('post');
  // Into the goal, past the posts.
  expect(shot(0, 18)).not.toContain('post');
});

test('a post rings for a moment, unlike wood, and is soon still', () => {
  for (const speed of SPEEDS) {
    const energy = (samples: Float32Array, from: number) => samples.slice(from * RATE).reduce((sum, v) => sum + v * v, 0);
    const post = hitWave(HIT_RECIPES.post, speed, 0, RATE);
    expect(energy(post, 0.05)).toBeGreaterThan(20 * energy(hitWave(HIT_RECIPES.row, speed, 0, RATE), 0.05));
    expect(energy(post, 0.05) / energy(post, 0)).toBeGreaterThan(0.05);
    expect(energy(post, 0.2) / energy(post, 0)).toBeLessThan(0.01);
  }
});

test('a ball that lies or rolls hits nothing', () => {
  expect(listen(createState({ ball: [0, 0] }), TICK_RATE)).toEqual([]);
  const rolling = createState({ ball: [0, -200] });
  rolling[S.ballVY] = perTick(0.5);
  expect(listen(rolling, TICK_RATE / 2)).toEqual([]);
});

test('steps that are played again are not heard again, but a hit that a correction adds is', () => {
  const sounds: BallHit[] = [];
  const finder = new HitFinder((sound) => sounds.push(sound));
  const start = towardsWall();
  listen(start.slice(), TICK_RATE / 5, finder);
  const once = sounds.length;
  expect(once).toBeGreaterThan(0);
  for (let again = 0; again < 5; again++) listen(start.slice(), TICK_RATE / 5, finder);
  expect(sounds.length).toBe(once);

  const missed: BallHit[] = [];
  const late = new HitFinder((sound) => missed.push(sound));
  listen(createState({ ball: [0, 200] }), TICK_RATE / 5, late);
  expect(missed.length).toBe(0);
  listen(start.slice(), TICK_RATE / 5, late);
  expect(missed.filter(({ surface }) => surface === 'wall').length).toBe(1);
});

test('a kick is heard once', () => {
  const ROW = 3;
  const kick = createState({ ball: [RODS[ROW].x + 27, 0] });
  const turning = createInput();
  turning[ROW * I.size + I.hold] = 1;
  turning[ROW * I.size + I.spin] = 300;
  expect(listen(kick, TICK_RATE / 10, undefined, [], turning).filter(({ surface }) => surface === 'row').length).toBe(1);
});

/** A row that swings from a ball it already touches, up to this speed in m/s. */
function swing(metres: number, finder?: HitFinder, sounds: BallHit[] = [], from = 0): BallHit[] {
  const ROW = 5;
  const state = createState({ ball: [RODS[ROW].x + 21, 0] });
  const input = createInput();
  input[ROW * I.size + I.hold] = 1;
  const listening = finder ?? new HitFinder((sound) => sounds.push(sound));
  for (let i = 0; i < TICK_RATE / 6; i++) {
    input[ROW * I.size + I.spin] = i > 10 && i < 40 ? Math.round(((metres * 1000) / TICK_RATE / 59.5 / RAD_PER_UNIT) / SPIN_INPUT_SHIFT) : 0;
    if (i >= from) listening.before(state);
    step(state, input);
    if (i >= from) listening.after(state);
  }
  return sounds;
}

/** The kicks of that row, and not the hits on the ones that the ball flies to. */
const atRow = (sounds: BallHit[]) => sounds.filter(({ surface, at }) => surface === 'row' && Math.abs(at[0] - RODS[5].x) < 50);

test('a shot from a foot that touches the ball is as loud as the ball gets fast, and heard once', () => {
  for (const metres of [1, 3, 5]) {
    const kicks = atRow(swing(metres));
    expect(kicks.length).toBe(1);
    // A word is shown for the fastest shots, by the speed that the ball has after them.
    expect(kicks[0].after).toBeCloseTo(kicks[0].speed, 1);
    // The hardest ones are heard before the foot is at full speed, so that the sound is not late.
    expect(kicks[0].speed).toBeGreaterThan(Math.min(metres * 0.7, 2.5));
    expect(kicks[0].speed).toBeLessThan(metres * 1.5);
  }
});

test('a correction in the middle of a shot neither repeats nor loses it', () => {
  for (let from = 0; from < 70; from++) {
    const sounds: BallHit[] = [];
    const finder = new HitFinder((sound) => sounds.push(sound));
    swing(4, finder);
    for (let again = 0; again < 3; again++) swing(4, finder, sounds, from);
    expect(atRow(sounds).length).toBe(1);
  }
});

const RATE = 48000;

/** Share of the strength that lies above 2 kHz. */
function brightness(samples: Float32Array): number {
  const share = 1 - Math.exp((-2 * Math.PI * 2000) / RATE);
  let low = 0;
  let [above, all] = [0, 0];
  for (const v of samples) {
    low += (v - low) * share;
    above += (v - low) ** 2;
    all += v ** 2;
  }
  return above / all;
}

test('the sounds start and end in silence and never clip', () => {
  const hits = Object.values(HIT_RECIPES).flatMap((recipe) => SPEEDS.map((speed) => hitWave(recipe, speed, 0, RATE)));
  const rolling = rollWave(RATE);
  for (const samples of [...hits, rolling]) {
    const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    expect(peak).toBeCloseTo(0.9, 3);
  }
  for (const samples of hits) {
    expect(Math.abs(samples[0])).toBeLessThan(0.05);
    expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.01);
  }
  // The roll goes on from its end to its start.
  expect(Math.abs(rolling[0] - rolling[rolling.length - 1])).toBeLessThan(0.3);
});

test('a hit on a figure starts hard, is full and low, and is over at once', () => {
  const hits = SPEEDS.map((speed) => hitWave(HIT_RECIPES.row, speed, 0, RATE));
  for (const samples of hits) {
    const energy = (from: number, to: number) => samples.slice(from * RATE, to * RATE).reduce((sum, v) => sum + v * v, 0);
    expect(samples.slice(0, 0.003 * RATE).reduce((max, v) => Math.max(max, Math.abs(v)), 0)).toBeGreaterThan(0.6);
    expect(energy(0, 0.04) / energy(0, 1)).toBeGreaterThan(0.99);
    expect(brightness(samples)).toBeLessThan(0.15);
  }
  expect(brightness(hits.at(-1)!)).toBeGreaterThan(brightness(hits[0]));
});

test('the roll is a smooth rush without hiss', () => {
  const rolling = rollWave(RATE);
  expect(brightness(rolling)).toBeLessThan(0.02);
  // As loud in every tenth of a second, without flutter or crackles.
  const parts = Array.from({ length: 40 }, (_, i) => rolling.slice(i * 0.1 * RATE, (i + 1) * 0.1 * RATE));
  const loud = parts.map((part) => Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length));
  expect(Math.max(...loud) / Math.min(...loud)).toBeLessThan(2.5);
});

test('every hit is solid: no tone stands out, and none is missing, as in a hollow thing', () => {
  for (const name of SURFACES.filter((surface) => surface !== 'post')) {
    for (let variant = 0; variant < VARIANTS; variant++) {
      const samples = hitWave(HIT_RECIPES[name], SPEEDS[variant], variant, RATE);
      // How strong each tone is, in dB, in steps of a semitone up to 2 kHz.
      const tones = Array.from({ length: 56 }, (_, i) => {
        const turn = (2 * Math.PI * 80 * 2 ** (i / 12)) / RATE;
        let [a, b] = [0, 0];
        for (let t = 0; t < samples.length; t++) {
          a += samples[t] * Math.cos(turn * t);
          b += samples[t] * Math.sin(turn * t);
        }
        return 10 * Math.log10(a * a + b * b);
      });
      for (let i = 3; i < tones.length - 3; i++) {
        const around = tones.slice(i - 3, i + 4).reduce((sum, v) => sum + v, 0) / 7;
        expect(Math.abs(tones[i] - around)).toBeLessThan(6);
      }
    }
  }
});

test('a ball that a foot holds down is silent, however hard the hand presses', () => {
  const ROW = 5;
  for (const press of [20, 60, 114, 300]) {
    for (const side of [1, -1]) {
      const state = createState({ ball: [RODS[ROW].x - side * 44, 0] });
      const input = createInput();
      input[ROW * I.size + I.hold] = 1;
      input[ROW * I.size + I.spin] = side * press;
      const sounds: BallHit[] = [];
      const finder = new HitFinder((sound) => sounds.push(sound));
      listen(state, TICK_RATE, finder, sounds, input);
      const [x, y, before] = [state[S.ballX], state[S.ballY], sounds.length];
      listen(state, TICK_RATE, finder, sounds, input);
      // Only if it is held. A harder press may have shot it away.
      if (Math.hypot(toMm(state[S.ballX] - x), toMm(state[S.ballY] - y)) < 1) expect(sounds.length).toBe(before);
    }
  }
});

test('a ball that is dropped on the pitch is heard at each bounce', () => {
  const state = createState({ ball: [0, 0] });
  state[S.ballZ] = toUnits(80);
  const bounces = listen(state, TICK_RATE).filter(({ surface }) => surface === 'ground');
  expect(bounces.length).toBeGreaterThan(2);
  expect(bounces[0].speed).toBeGreaterThan(1);
});

test('each echo comes up and fades softly, without a second sound in it', () => {
  for (const of of ['long', 'short'] as const) {
    const samples = echoWave(of, RATE, 0);
    const { fade, rise } = ECHOES[of];
    const loud = (from: number) => {
      const part = samples.slice(from * RATE, (from + rise) * RATE);
      return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
    };
    expect(Math.abs(samples[0])).toBeLessThan(0.01);
    expect(loud(0)).toBeLessThan(loud(2 * rise));
    expect(loud(5 * fade)).toBeLessThan(loud(2 * rise) / 50);
  }
});

test('the countdown is heard once for each number and when the ball drops, also if a correction shows a number again', () => {
  const heard = (numbers: (number | null)[]) => {
    const count = new CountdownCue();
    return numbers.map((number) => count.follow(number)).filter((of): of is CountdownBeat => of !== null);
  };
  expect(heard([0, 0, 3, 3, 2, 2, 1, 1, 0, 0])).toEqual(['number', 'number', 'number', 'start']);
  expect(heard([3, 2, 3, 2, 1, 2, 1, 0])).toEqual(['number', 'number', 'number', 'start']);
  expect(heard([0, 3, 2, 1, 0, 0, 3, 2, 1, 0]).length).toBe(8);
  // Leaving a match in the middle of it is no start.
  expect(heard([3, 2, 1, null, 0])).toEqual(['number', 'number', 'number']);
});

test('the sounds of the match start and end in silence and never clip', () => {
  for (const samples of [countdownWave('number', RATE), countdownWave('start', RATE), netWave(RATE)]) {
    const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    expect(peak).toBeCloseTo(0.9, 2);
    expect(Math.abs(samples[0])).toBeLessThan(0.01);
    expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.01);
  }
  // A number is over before the next one.
  expect(COUNTDOWN_NOTES.number[1]).toBeLessThan(0.8);
});

test('the net swishes evenly without a bang, and then the ball drops to the ground', () => {
  const net = netWave(RATE);
  const loud = (from: number, to: number, samples = net) => {
    const part = samples.slice(from * RATE, to * RATE);
    return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
  };
  // A bang is loudest at its start and fades from there.
  expect(loud(0.09, 0.13)).toBeGreaterThan(0.8 * loud(0, 0.04));
  expect(loud(0.2, 0.3)).toBeLessThan(loud(0.04, 0.13) / 2);
  // Nothing low is in the swish, only in the drop.
  let v = 0;
  const low = net.map((sample) => (v += (sample - v) * (1 - Math.exp((-2 * Math.PI * 150) / RATE))));
  expect(loud(0, 0.3, low)).toBeLessThan(loud(0, 0.3) / 5);
  expect(loud(0.64, 0.68, low)).toBeGreaterThan(5 * loud(0, 0.3, low));
  expect(loud(1.35, 1.5)).toBeLessThan(0.002);
});

test('the ball and the effects each keep their own volume', () => {
  const usual = parseSettings(null);
  expect(usual.volume).toEqual({ ball: 0.8, effects: 0.8 });
  const volumes = { ball: 0, effects: 0.35 };
  expect(parseSettings(writeSettings({ ...usual, volume: volumes })).volume).toEqual(volumes);
  expect(parseSettings('{"volume":{"ball":9,"effects":"loud"}}').volume).toEqual({ ball: 1, effects: 0.8 });
  expect(parseSettings('{"volume":null}').volume).toEqual(usual.volume);
});

test('a goal is told once, with the team that scored, and not when a match starts or is left', () => {
  const cue = new GoalCue();
  expect([null, [2, 1], [2, 1], [3, 1], [3, 1], [3, 2], [2, 2], null, [0, 0]].map((score) => cue.follow(score as [number, number] | null))).toEqual(
    [null, null, null, 0, null, 1, null, null, null],
  );
});
