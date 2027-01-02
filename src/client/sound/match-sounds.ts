import { below, ending, level, random } from './samples.ts';

// The sounds of the match around the ball: the countdown and the explosion after a goal. They are the same in every arena.

interface Thump {
  readonly seconds: number;
  /** The boom falls from this tone to that one, in Hz, in about this many seconds. It never rests on a note, which would sound like a tube. */
  readonly fall: readonly [from: number, to: number, seconds: number];
  /** The time in which the boom fades to a third, in seconds. */
  readonly fade: number;
  /** The bang at the start: how loud, its highest tone in Hz, and the seconds in which it fades to a third. */
  readonly bang: readonly [loud: number, hz: number, fade: number];
}

/** A light thump for 3, 2 and 1, and a bigger, brighter one when the ball drops. */
export const COUNT = {
  number: { seconds: 0.25, fall: [620, 170, 0.03], fade: 0.035, bang: [0.9, 1500, 0.016] },
  start: { seconds: 0.45, fall: [1000, 210, 0.045], fade: 0.065, bang: [1.2, 2600, 0.03] },
} as const satisfies Record<string, Thump>;
export type Beat = keyof typeof COUNT;

export function beat(of: Beat, rate: number): Float32Array<ArrayBuffer> {
  const { seconds, fall, fade, bang } = COUNT[of];
  const samples = new Float32Array(Math.ceil(seconds * rate));
  const next = random(11);
  const dark = below(bang[1], rate);
  const cloud = [0, 0];
  let turns = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = i / rate;
    let burst = next();
    for (let k = 0; k < cloud.length; k++) burst = cloud[k] += (burst - cloud[k]) * dark;
    // Noise loses strength with its high tones.
    burst *= (bang[0] * Math.exp(-s / bang[2])) / Math.sqrt(dark);
    turns += (fall[1] + (fall[0] - fall[1]) * Math.exp(-s / fall[2])) / rate;
    const boom = Math.sin(2 * Math.PI * turns) * Math.exp(-s / fade);
    samples[i] = Math.tanh(1.8 * (burst + boom)) * Math.min(1, s / 0.0015);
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
