import { describe, expect, test } from 'bun:test';
import { Glob } from 'bun';
import { createState, hashState, step } from '../src/core/index.ts';
import { cos, sin, sqrt } from '../src/core/math.ts';
import { PRACTICE_LAYOUTS, random, wildInputs } from './helpers.ts';

function wildRun(seed: number, ticks: number): string {
  const s = createState(PRACTICE_LAYOUTS[seed % PRACTICE_LAYOUTS.length](0));
  const inputs = wildInputs(seed);
  for (let i = 0; i < ticks; i++) step(s, inputs());
  return hashState(s);
}

describe('determinism', () => {
  test('the same inputs give the same state', () => {
    for (let seed = 1; seed <= 5; seed++) expect(wildRun(seed, 5000)).toBe(wildRun(seed, 5000));
  });

  test('a fixed run gives a known hash', () => {
    // A change here means the locked run no longer matches: bump PHYSICS_VERSION.
    expect(wildRun(7, 20000)).toBe('a56a4b152f4126b5');
  });

  test('interleaving two simulations leaks nothing between them', () => {
    const a = createState(PRACTICE_LAYOUTS[0](0));
    const b = createState(PRACTICE_LAYOUTS[1](0));
    const inA = wildInputs(1);
    const inB = wildInputs(5);
    for (let i = 0; i < 3000; i++) {
      step(a, inA());
      step(b, inB());
    }
    const alone = createState(PRACTICE_LAYOUTS[0](0));
    const inAlone = wildInputs(1);
    for (let i = 0; i < 3000; i++) step(alone, inAlone());
    expect(hashState(a)).toBe(hashState(alone));
  });

  test('resuming from a copied snapshot matches playing on', () => {
    const s = createState(PRACTICE_LAYOUTS[0](0));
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
    const s = createState(PRACTICE_LAYOUTS[0](0));
    const hash = hashState(s);
    for (let i = 0; i < s.length; i++) {
      s[i] ^= 1;
      expect(hashState(s)).not.toBe(hash);
      s[i] ^= 1;
    }
  });

  test('the core uses no clock, randomness, DOM, three.js or inexact Math', async () => {
    const allowed = /Math\.(abs|floor|min|max|imul)\b/g;
    for (const file of [...new Glob('src/core/*.ts').scanSync(), 'src/config.ts']) {
      const code = (await Bun.file(file).text())
        .replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
        .replace(allowed, '');
      expect(code).not.toMatch(/\bMath\.|\bDate\b|performance|\*\*|window|document|three/);
      for (const [, from] of code.matchAll(/from '([^']+)'/g)) expect(from).toMatch(/^\.\/|^\.\.\/config\.ts$/);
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
