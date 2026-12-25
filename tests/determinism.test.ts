import { describe, expect, test } from 'bun:test';
import { Glob } from 'bun';
import {
  createState,
  hashState,
  patternOpponent,
  parseRecording,
  Playback,
  Recorder,
  runReplay,
  S,
  SITUATIONS,
  step,
} from '../src/core/index.ts';
import { cos, sin, sqrt } from '../src/core/math.ts';
import { holdRod, random, wildInputs } from './helpers.ts';

function wildRun(seed: number, ticks: number): string {
  const s = createState(SITUATIONS[seed % SITUATIONS.length].layout(0));
  const inputs = wildInputs(seed);
  for (let i = 0; i < ticks; i++) step(s, inputs());
  return hashState(s);
}

describe('determinism', () => {
  test('the same inputs give the same state', () => {
    for (let seed = 1; seed <= 5; seed++) expect(wildRun(seed, 5000)).toBe(wildRun(seed, 5000));
  });

  test('a fixed run gives a known hash', () => {
    // A change here means old replays no longer hold: bump PHYSICS_VERSION.
    expect(wildRun(7, 20000)).toBe('9e793368a33e8230');
  });

  test('interleaving two simulations leaks nothing between them', () => {
    const a = createState(SITUATIONS[0].layout(0));
    const b = createState(SITUATIONS[1].layout(0));
    const inA = wildInputs(1);
    const inB = wildInputs(5);
    for (let i = 0; i < 3000; i++) {
      step(a, inA());
      step(b, inB());
    }
    const alone = createState(SITUATIONS[0].layout(0));
    const inAlone = wildInputs(1);
    for (let i = 0; i < 3000; i++) step(alone, inAlone());
    expect(hashState(a)).toBe(hashState(alone));
  });

  test('resuming from a copied snapshot matches playing on', () => {
    const s = createState(SITUATIONS[0].layout(0));
    const inputs = wildInputs(3);
    for (let i = 0; i < 1234; i++) step(s, inputs());
    const resumed = Int32Array.from(JSON.parse(JSON.stringify(Array.from(s))));
    for (let i = 0; i < 3000; i++) {
      const input = inputs();
      step(s, input);
      step(resumed, input);
    }
    expect(hashState(resumed)).toBe(hashState(s));
  });

  test('every state word changes the hash', () => {
    const s = createState(SITUATIONS[0].layout(0));
    const hash = hashState(s);
    for (let i = 0; i < s.length; i++) {
      s[i] ^= 1;
      expect(hashState(s)).not.toBe(hash);
      s[i] ^= 1;
    }
  });

  test('the core uses no clock, randomness, DOM, three.js or inexact Math', async () => {
    const allowed = /Math\.(abs|floor|min|max|imul)\b/g;
    for await (const file of new Glob('src/core/*.ts').scan()) {
      const code = (await Bun.file(file).text())
        .replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
        .replace(allowed, '');
      expect(code).not.toMatch(/\bMath\.|\bDate\b|performance|\*\*|window|document|three/);
      for (const [, from] of code.matchAll(/from '([^']+)'/g)) expect(from).toStartWith('./');
    }
  });

  test('rebuilt maths is accurate', () => {
    const next = random(1);
    for (let i = 0; i < 20000; i++) {
      const a = (next() * 8 - 4) * Math.PI;
      expect(Math.abs(sin(a) - Math.sin(a))).toBeLessThan(1e-9);
      expect(Math.abs(cos(a) - Math.cos(a))).toBeLessThan(1e-9);
      const v = 10 ** (next() * 16 - 8);
      expect(Math.abs(sqrt(v) / Math.sqrt(v) - 1)).toBeLessThan(1e-12);
    }
    expect(sqrt(0)).toBe(0);
  });
});

describe('recordings', () => {
  function playShot(recorder: Recorder, extraTicks: number) {
    const s = createState(SITUATIONS[0].layout(0));
    recorder.begin(s);
    const play = (spin: number, ticks: number) => {
      for (let i = 0; i < ticks; i++) {
        const input = holdRod(5, spin);
        patternOpponent(s, 1, input);
        step(s, input);
        recorder.push(input, s);
      }
    };
    play(0, 400);
    play(1500, 14);
    play(0, extraTicks);
    return s;
  }

  test('a clip of the last shot replays to the hash of the live run', () => {
    const recorder = new Recorder();
    playShot(recorder, 900);
    const clip = recorder.lastShot()!;
    expect(clip.inputs.length).toBeLessThan(900);
    const result = runReplay(parseRecording(JSON.parse(JSON.stringify(clip))));
    expect(result.finalHash).toBe(clip.finalHash);
    const playback = new Playback(clip);
    while (!playback.done) playback.step();
    expect(playback.state[S.shotCount]).toBeGreaterThan(0);
  });

  test('the last shot survives a reset and a minute without shots', () => {
    const recorder = new Recorder();
    playShot(recorder, 100);
    const clip = recorder.lastShot()!;
    const s = createState(SITUATIONS[0].layout(0));
    recorder.begin(s);
    expect(recorder.lastShot()).toEqual(clip);

    playShot(recorder, 240 * 70);
    const late = recorder.lastShot()!;
    expect(runReplay(late).matches).toBe(true);
  });

  test('a changed input is noticed', () => {
    const recorder = new Recorder();
    playShot(recorder, 200);
    const clip = JSON.parse(JSON.stringify(recorder.lastShot()));
    const flick = clip.inputs.findIndex((packed: number[]) =>
      packed.some((value: number, index: number) => index % 2 === 1 && Math.abs(value) > 1),
    );
    expect(flick).toBeGreaterThanOrEqual(0);
    const valueAt = clip.inputs[flick].findIndex((value: number, index: number) => index % 2 === 1 && Math.abs(value) > 1);
    clip.inputs[flick][valueAt] += clip.inputs[flick][valueAt] > 0 ? -1 : 1;
    expect(runReplay(parseRecording(clip)).matches).toBe(false);
  });

  test('broken files are refused', () => {
    const recorder = new Recorder();
    playShot(recorder, 200);
    const clip = recorder.lastShot()!;
    for (const change of [
      null,
      {},
      { ...clip, physics: -1 },
      { ...clip, start: [1, 2, 3] },
      { ...clip, start: clip.start.map(() => 0.5) },
      { ...clip, inputs: [[999, 1]] },
      { ...clip, inputs: [[0, 1e9]] },
      { ...clip, inputs: [] },
    ]) {
      expect(() => parseRecording(change)).toThrow();
    }
  });
});
