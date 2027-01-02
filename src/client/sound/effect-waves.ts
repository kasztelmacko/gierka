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

const NET_SECONDS = 0.95;
/** The net catches the ball, and then swings back and forth: when, how loud, and how quickly each swing comes and goes, in seconds. */
const NET_SWINGS = [[0, 1, 0.014, 0.1], [0.23, 0.3, 0.045, 0.08], [0.45, 0.11, 0.05, 0.07]] as const;
/** About this many cords rub on each other in a second when the net moves the most. */
const CORDS = 1400;

/** The ball flies into the net of a real football goal: a soft thump as it is caught, and the swish of the cords. */
export function netWave(rate: number): Float32Array<ArrayBuffer> {
  const samples = new Float32Array(Math.ceil(NET_SECONDS * rate));
  const next = seededNoise(5);
  const low = lowpass(420, rate);
  const rubbed = Math.exp(-1 / (0.0025 * rate));
  const [smooth, rest] = [[0, 0, 0], [0, 0]];
  let [rub, turns] = [0, 0];
  for (let i = 0; i < samples.length; i++) {
    const s = i / rate;
    let moving = 0;
    for (const [at, loud, rise, fade] of NET_SWINGS) {
      if (s > at) moving += loud * (1 - Math.exp(-(s - at) / rise)) * Math.exp(-(s - at) / fade);
    }
    // Many small rubs and not one even noise, which would be a hiss.
    rub *= rubbed;
    if ((next() + 1) / 2 < (CORDS * Math.sqrt(moving)) / rate) rub += (next() + 1) / 2;
    // The quicker the cords move, the brighter they are. High tones are left out, because they hiss.
    const high = lowpass(900 + 2300 * moving, rate);
    let swish = next() * (0.25 + rub) * moving;
    for (let k = 0; k < smooth.length; k++) swish = smooth[k] += (swish - smooth[k]) * high;
    for (let k = 0; k < rest.length; k++) swish -= rest[k] += (swish - rest[k]) * low;
    // It falls and is gone before the ear finds a note in it.
    turns += (75 + 90 * Math.exp(-s / 0.02)) / rate;
    const thump = Math.sin(2 * Math.PI * turns) * Math.exp(-s / 0.035) * Math.min(1, s / 0.004);
    samples[i] = Math.tanh(3.5 * swish + 0.55 * thump);
  }
  return fadeOut(normalize(samples, 0.9), 0.15, rate);
}
