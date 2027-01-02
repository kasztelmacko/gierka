import { fadeOut, lowpass, normalize, seededNoise } from './waveform.ts';

// The sounds of the effects: the countdown and the explosion after a goal. They are the same in every arena.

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

const BLAST_SECONDS = 2;

/** A comic explosion: a hard bang, a boom that falls, and a rumble that gets darker until it is gone. */
export function explosionWave(rate: number): Float32Array<ArrayBuffer> {
  const samples = new Float32Array(BLAST_SECONDS * rate);
  const next = seededNoise(5);
  const uneven = lowpass(9, rate);
  const soft = lowpass(3000, rate);
  const cloud = [0, 0];
  let [crumble, turns, last] = [0, 0, 0];
  for (let i = 0; i < samples.length; i++) {
    const s = i / rate;
    const noise = next();
    // First all tones of the blast, soon only the low ones.
    const dark = lowpass(260 + 2600 * Math.exp(-s / 0.07) + 500 * Math.exp(-s / 0.35), rate);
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
  return fadeOut(normalize(samples, 0.9), 0.4, rate);
}
