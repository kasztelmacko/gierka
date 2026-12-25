import {
  createInput,
  I,
  INPUT_SIZE,
  type SimState,
  S,
  type TickInput,
  toMm,
} from '../src/core/index.ts';

/** Small seeded generator so that fuzz runs are repeatable. */
export function random(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rod input that changes every few ticks: slides, swings, violent flicks and pauses. */
export function wildInputs(seed: number): () => TickInput {
  const next = random(seed);
  const input = createInput();
  return () => {
    for (let c = 0; c < INPUT_SIZE; c += I.size) {
      if (next() < 0.05) input[c + I.slide] = Math.floor(next() * 20001) - 10000;
      if (next() < 0.1) input[c + I.spin] = Math.floor((next() - 0.5) ** 3 * 60000);
      if (next() < 0.02) input[c + I.hold] = next() < 0.8 ? 1 : 0;
    }
    return input;
  };
}

export const holdRod = (rod: number, spin = 0, slide = 0): TickInput => {
  const input = createInput();
  input[rod * I.size + I.hold] = 1;
  input[rod * I.size + I.spin] = spin;
  input[rod * I.size + I.slide] = slide;
  return input;
};

export const ballX = (s: SimState) => toMm(s[S.ballX]);
export const ballY = (s: SimState) => toMm(s[S.ballY]);
