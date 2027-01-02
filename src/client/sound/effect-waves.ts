import { fadeOut, lowpass, normalize, seededNoise } from './waveform.ts';

// The sounds of the effects: the countdown and the net after a goal. They are the same in every arena.

/** The note of 3, 2 and 1 in Hz, and the one an octave higher when the ball drops, each with the seconds it lasts. */
export const COUNTDOWN_NOTES = { number: [392, 0.35], start: [784, 0.8] } as const;
export type CountdownBeat = keyof typeof COUNTDOWN_NOTES;

/** What a wooden bar sounds with: how many times as high, how loud, and how much quicker it is gone. */
const BAR = [[1, 1, 1], [2, 0.3, 2], [3.93, 0.14, 8]] as const;

/** A struck wooden bar. It has a clear note, unlike the ball, so that nobody takes one for the other. */
export function countdownWave(of: CountdownBeat, rate: number): Float32Array<ArrayBuffer> {
  const [hz, seconds] = COUNTDOWN_NOTES[of];
  const samples = new Float32Array(Math.ceil(seconds * rate));
  for (let i = 0; i < samples.length; i++) {
    const s = i / rate;
    // It starts a bit higher, like a pop in a comic.
    const turns = hz * (s + 0.25 * 0.008 * (1 - Math.exp(-s / 0.008)));
    for (const [higher, loud, quicker] of BAR) {
      samples[i] += loud * Math.sin(2 * Math.PI * higher * turns) * Math.exp((-s * quicker * 4.5) / seconds);
    }
    samples[i] *= Math.min(1, s / 0.0015);
  }
  return fadeOut(normalize(samples, 0.9), 0.05, rate);
}

const NET_SECONDS = 1.5;
/** The cords slide on each other this long, in seconds, about equally loud. A sound that fades from its start is an explosion. */
const NET_STRETCHES = 0.14;
/** About this many cords rub on each other in a second. */
const CORDS = 900;
/** The ball drops from the net to the ground and bounces once: when, and how loud. */
const NET_DROPS = [[0.64, 1], [1.08, 0.2]] as const;

/** How much the net moves, this many seconds after the ball flew in. */
function netMoves(s: number): number {
  const snap = 0.9 * Math.exp(-s / 0.004);
  const stretch = (0.7 + (0.3 * s) / NET_STRETCHES) / (1 + Math.exp((s - NET_STRETCHES) / 0.008));
  const settle = 0.3 * (1 - Math.exp(-s / 0.1)) * Math.exp(-Math.max(0, s - 0.24) / 0.09);
  return Math.min(1, s / 0.001) * (snap + stretch + settle);
}

/**
 * The ball flies into the net of a real football goal, built after a recording of one: the cords snap tight, swish while the
 * net stretches, and settle. Then the ball drops to the ground. The net itself has no low tones, which would be a bang.
 */
export function netWave(rate: number): Float32Array<ArrayBuffer> {
  const samples = new Float32Array(Math.ceil(NET_SECONDS * rate));
  const next = seededNoise(5);
  const [low, middle, high] = [lowpass(520, rate), lowpass(1500, rate), lowpass(5200, rate)];
  const rubbed = Math.exp(-1 / (0.0016 * rate));
  const [smooth, rest] = [[0, 0, 0], [0, 0]];
  let rub = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = i / rate;
    // Many small rubs and not one even noise, which would be a hiss.
    rub *= rubbed;
    if ((next() + 1) / 2 < CORDS / rate) rub += (next() + 1) / 2;
    let swish = next() * (0.3 + rub) * netMoves(s);
    for (let k = 0; k < smooth.length; k++) swish = smooth[k] += (swish - smooth[k]) * (k === 0 ? middle : high);
    for (let k = 0; k < rest.length; k++) swish -= rest[k] += (swish - rest[k]) * low;
    samples[i] = Math.tanh(3.2 * swish);
  }
  for (const [at, loud] of NET_DROPS) {
    for (let i = Math.round(at * rate); i < samples.length; i++) {
      const s = i / rate - at;
      // It falls and is gone before the ear finds a note in it.
      const turns = 105 * s + 200 * 0.006 * (1 - Math.exp(-s / 0.006));
      // The second tone is for small speakers, which do not play the first.
      const thud = Math.sin(2 * Math.PI * turns) * Math.exp(-s / 0.011) + 0.35 * Math.sin(5 * Math.PI * turns) * Math.exp(-s / 0.005);
      samples[i] += loud * thud * Math.min(1, s / 0.001);
    }
  }
  return fadeOut(normalize(samples, 0.9), 0.15, rate);
}
