import { below, ending, level, random } from './samples.ts';

// The sounds of the match around the ball: the countdown and the explosion after a goal. They are the same in every arena.

/** The note of 3, 2 and 1 in Hz, and the one an octave higher when the ball drops, each with the seconds it lasts. */
export const COUNT = { number: [262, 0.4], start: [523, 0.85] } as const;
export type Beat = keyof typeof COUNT;

/** What a heavy wooden bar sounds with: how many times as high, how loud, and how much quicker it is gone. */
const BAR = [[0.5, 0.6, 1.5], [1, 1, 1], [2, 0.3, 2], [3.93, 0.14, 8]] as const;

/** A struck wooden bar. It has a clear note, unlike the ball, so that nobody takes one for the other. */
export function beat(of: Beat, rate: number): Float32Array<ArrayBuffer> {
  const [hz, seconds] = COUNT[of];
  const samples = new Float32Array(Math.ceil(seconds * rate));
  for (let i = 0; i < samples.length; i++) {
    const s = i / rate;
    // It starts a bit higher, like a pop in a comic.
    const turns = hz * (s + 0.25 * 0.008 * (1 - Math.exp(-s / 0.008)));
    for (const [higher, loud, quicker] of BAR) {
      samples[i] += loud * Math.sin(2 * Math.PI * higher * turns) * Math.exp((-s * quicker * 4.5) / seconds);
    }
    // Pressed together, which makes it fuller.
    samples[i] = Math.tanh(1.5 * samples[i]) * Math.min(1, s / 0.0015);
  }
  return ending(level(samples, 0.9), 0.05, rate);
}

const BLAST_SECONDS = 2;

/** A comic explosion: a hard bang, a boom that falls, and a rumble that gets darker until it is gone. */
export function explosion(rate: number): Float32Array<ArrayBuffer> {
  const samples = new Float32Array(BLAST_SECONDS * rate);
  const next = random(5);
  const uneven = below(9, rate);
  const soft = below(3000, rate);
  const cloud = [0, 0];
  let [crumble, turns, last] = [0, 0, 0];
  for (let i = 0; i < samples.length; i++) {
    const s = i / rate;
    const noise = next();
    // First all tones of the blast, soon only the low ones.
    const dark = below(260 + 2600 * Math.exp(-s / 0.07) + 500 * Math.exp(-s / 0.35), rate);
    let blast = noise;
    for (let k = 0; k < cloud.length; k++) blast = cloud[k] += (blast - cloud[k]) * dark;
    // Noise loses strength with its high tones.
    blast /= Math.sqrt(dark);
    crumble += (noise - crumble) * uneven;
    const rumble = blast * (1.6 * Math.exp(-s / 0.08) + 1.1 * Math.exp(-s / 0.38) * (1 + 30 * crumble));
    turns += (58 + 130 * Math.exp(-s / 0.07)) / rate;
    const boom = Math.sin(2 * Math.PI * turns) * Math.exp(-s / 0.24);
    // Pressed together, the boom gets tones that small speakers can play too.
    last += (Math.tanh(2.4 * (rumble + boom)) * Math.min(1, s / 0.002) - last) * soft;
    samples[i] = last;
  }
  return ending(level(samples, 0.9), 0.4, rate);
}

/** Tells when the countdown goes on, from the ticks that are left and the number that stands for them. */
export class Count {
  private last = 0;

  /** To be called for each frame with the number that is shown, 0 for none, or null outside of a match. */
  follow(number: number | null): Beat | null {
    const { last } = this;
    // A correction by the server can show a number again for a moment, which is not heard twice.
    if (number !== null && number > last && last > 0) return null;
    this.last = number ?? 0;
    if (number === null || number === last) return null;
    return number > 0 ? 'number' : last === 1 ? 'start' : null;
  }
}
