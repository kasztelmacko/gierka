import { fadeOut, lowpass, normalize, seededNoise } from './waveform.ts';

// The sounds of a light ball on solid wood. They are computed here, so there are no sound files to load.
//
// Each hit starts like two billiard balls that meet: they push each other away within a third of a millisecond, and
// that jerk is the click. Below it lies a short thud, which gives it weight. Notes that stand out, gaps between them
// and quick echoes all sound like an empty tube, so there are none. Only the steel of a goal rings. High tones sound like glass, so the wood swallows
// them. A harder hit is shorter, and so brighter.

/** Radius of a billiard ball in metres, and the speed of sound in m/s. */
const RADIUS = 0.0286;
const SOUND = 343;
/** How long two balls touch when they meet at 1 m/s, in ms. */
const CONTACT = 0.3;

interface HitRecipe {
  readonly seconds: number;
  /** How many times as long as two balls the ball touches it. Longer is duller. */
  readonly contact: number;
  /** How many times as large as a billiard ball it sounds. Larger is lower. */
  readonly size: number;
  /** How much the click grows beside the body with the speed: 0 is not at all. It makes hard hits snap. */
  readonly snap: number;
  /**
   * The thud below the click: how loud, how many swings each of its tones lives, where about one leaves no note, and
   * how many times as high as usual it is.
   */
  readonly thud: readonly [loud: number, swings: number, higher: number];
  /** How hard it is pressed together, which makes it fuller. */
  readonly press: number;
  /** What it rings with after the knock. Only metal does. */
  readonly ring?: readonly (readonly [hz: number, loud: number, fadeMs: number])[];
}

/** What the ball hits: a figure or a bar, a wall, a post or the crossbar of a goal, or the pitch. */
export const SURFACES = ['row', 'wall', 'post', 'ground'] as const;
export type Surface = (typeof SURFACES)[number];

/**
 * A thick steel bar, struck. Its tones do not belong to one note, and they are close together and soon gone, so that it
 * clanks. A few clear notes would be a tube, and only high ones would be glass.
 */
const STEEL = [
  [430, 0.3, 60], [760, 0.4, 75], [1187, 0.5, 75], [1640, 0.38, 60], [2322, 0.3, 45], [3000, 0.16, 30], [3840, 0.1, 20],
] as const;

export const HIT_RECIPES: Readonly<Record<Surface, HitRecipe>> = {
  /** A light ball on something solid all through: a hard start, and over at once. */
  row: { seconds: 0.12, contact: 1.42, size: 1.54, thud: [0.94, 0.57, 3.03], press: 1.4, snap: 0.12 },
  /** A thick wooden beam: lower and duller than a figure. */
  wall: { seconds: 0.14, contact: 1.88, size: 1.34, thud: [0.86, 0.56, 2.23], press: 1.4, snap: 0.1 },
  /** As hard a knock as on a figure, and the steel rings for a moment. */
  post: { seconds: 0.35, contact: 1.42, size: 1.54, thud: [0.94, 0.57, 3.03], press: 1.4, snap: 0.12, ring: STEEL },
  /** The stone under the cloth, which takes the edge off. */
  ground: { seconds: 0.12, contact: 1.58, size: 1.41, thud: [1.09, 0.56, 2.85], press: 1, snap: 0.1 },
};

/** The speeds in m/s that hits are made for. One in between takes the nearest. */
export const SPEEDS = [0.3, 1, 3, 8] as const;
/** Each of them is made in this many variants, because no two hits are the same. */
export const VARIANTS = 4;

/**
 * Wood swallows the tones above this, in Hz, at 1 m/s, and glass does not. A harder hit keeps a few more of them.
 */
const WOOD = 1500;

/**
 * What the air does when two balls push each other away: each is a sphere that jumps to another speed, in opposite
 * directions, and the far one is heard a moment later. `apart` is that moment, as a share of the longest there is.
 */
function click(contactMs: number, radius: number, apart: number, rate: number): Float32Array<ArrayBuffer> {
  // Finer than the samples, because all of it lasts only some ten of them.
  const fine = 8;
  const dt = 1 / (rate * fine);
  const contact = contactMs / 1000;
  const fade = SOUND / radius;
  const late = Math.round(((apart * 2 * radius) / SOUND) / dt);
  const push = Math.ceil(contact / dt);
  const ring = Math.ceil(6 / fade / dt);
  const one = new Float32Array(push + ring);
  for (let i = 0; i < push; i++) {
    const force = Math.sin((Math.PI * i) / push) ** 1.5;
    for (let j = 0; j < ring; j++) {
      const a = fade * j * dt;
      one[i + j] += force * Math.exp(-a) * (Math.cos(a) - Math.sin(a));
    }
  }
  const samples = new Float32Array(Math.ceil((one.length + late) / fine) + 1);
  for (let i = 0; i < one.length; i++) {
    samples[Math.floor(i / fine)] += one[i];
    samples[Math.floor((i + late) / fine)] -= one[i];
  }
  return normalize(samples, 1);
}

/** The tones of a thud, in Hz. */
const THUD_TONES = [110, 180, 300, 490, 800, 1300] as const;

/** Each tone is gone before the ear can find a note in it, and together they leave no gap, which would sound hollow. */
function thudTones([loud, swings, higher]: HitRecipe['thud'], next: () => number): number[][] {
  return THUD_TONES.map((usual) => {
    const hz = usual * higher * (1 + 0.05 * next());
    // Turned around, because the click would cancel a part of it otherwise.
    return [hz, -loud * (THUD_TONES[0] / usual) ** 0.4, (1000 * swings) / hz];
  });
}

/** The thud starts this many times higher, and falls to its place in about this many ms, which makes it pop like in a comic. */
const POP = 1.5;
const POP_MS = 3;

/** How loud the ring is beside the knock. */
const RING = 0.4;

/** The sound of one hit at this speed in m/s. */
export function hitWave(recipe: HitRecipe, speed: number, variant: number, rate: number): Float32Array<ArrayBuffer> {
  const { seconds, contact, size, thud, press, snap, ring } = recipe;
  const samples = new Float32Array(Math.ceil(seconds * rate));
  const next = seededNoise(variant + 1);
  const contactMs = CONTACT * contact * speed ** -0.2 * (1 + 0.08 * next());
  const jerk = click(contactMs, RADIUS * size, 0.75 + 0.25 * next(), rate);
  for (let i = 0; i < jerk.length; i++) samples[i] += jerk[i] * speed ** snap;
  const tones = thudTones(thud, next);
  for (let i = 0; i < samples.length; i++) {
    const ms = (i / rate) * 1000;
    // The time as a tone that falls has lived it.
    const lived = ms + (POP - 1) * POP_MS * (1 - Math.exp(-ms / POP_MS));
    // The push gets through to the table as quickly as the balls touch.
    const through = Math.min(1, ms / contactMs);
    for (const [hz, loud, fade] of tones) samples[i] += loud * Math.sin((2 * Math.PI * hz * lived) / 1000) * Math.exp(-ms / fade) * through;
  }
  const soft = lowpass(WOOD * speed ** snap, rate);
  const wood = [0, 0];
  for (let i = 0; i < samples.length; i++) {
    let v = Math.tanh(samples[i] * press);
    for (let k = 0; k < wood.length; k++) v = wood[k] += (v - wood[k]) * soft;
    samples[i] = v;
  }
  for (const [usual, loud, fade] of ring ?? []) {
    const hz = usual * (1 + 0.01 * next());
    for (let i = 0; i < samples.length; i++) {
      const s = i / rate;
      // Steel has each tone twice, nearly the same, which makes it shimmer. A harder hit brings out the high ones.
      const both = Math.sin(2 * Math.PI * hz * s) + 0.6 * Math.sin(2 * Math.PI * hz * 1.012 * s);
      samples[i] += RING * loud * (usual / 1000) ** (0.3 * Math.log10(speed)) * both * Math.exp((-s * 1000) / fade) * Math.min(1, (s * 1000) / contactMs);
    }
  }
  return normalize(fadeOut(samples, 0.03, rate), 0.9);
}

/** Seconds of the roll below. Long, so that nobody hears it repeat. */
const ROLL_SECONDS = 8;
/** The gusts in it: how often each comes back in that time, and how much it moves the tone and the loudness. */
const GUSTS = [[2, 0.11], [5, 0.08], [9, 0.05]] as const;

/**
 * The ball rolls with a soft rush, like wind: only low tones in slow gusts, without hiss and without grains. It can be repeated
 * without a gap. Played quicker it is higher, for a quicker ball.
 */
export function rollWave(rate: number): Float32Array<ArrayBuffer> {
  const length = ROLL_SECONDS * rate;
  const fade = Math.round(0.5 * rate);
  const next = seededNoise(1);
  const [low, even, soft] = [lowpass(120, rate), lowpass(14, rate), lowpass(380, rate)];
  const raw = new Float32Array(length + fade);
  const [smooth, rest] = [[0, 0, 0, 0], [0, 0]];
  const calm = [0, 0];
  let strength = 0;
  // The first second only brings the filters to their usual strength.
  for (let i = -rate; i < raw.length; i++) {
    let gust = 1;
    for (const [times, much] of GUSTS) gust += much * Math.sin(2 * Math.PI * times * (i / length + times * 0.37));
    const high = lowpass(270 * gust, rate);
    let v = next();
    for (let k = 0; k < smooth.length; k++) v = smooth[k] += (v - smooth[k]) * high;
    for (let k = 0; k < rest.length; k++) v -= rest[k] += (v - rest[k]) * low;
    // Noise flutters. Most of that is evened out, so that it flows.
    strength += (v * v - strength) * even;
    v *= gust / (strength + 1e-12) ** 0.45;
    for (let k = 0; k < calm.length; k++) v = calm[k] += (v - calm[k]) * soft;
    if (i >= 0) raw[i] = v;
  }
  const samples = raw.slice(0, length);
  for (let i = 0; i < fade; i++) samples[i] = raw[i] * Math.sqrt(i / fade) + raw[length + i] * Math.sqrt(1 - i / fade);
  return normalize(samples, 0.9);
}

/**
 * The long echo is for the roll, and the short one for hits, which come quickly one after another.
 * Each has the time in seconds in which it fades to a third, and the time in which it rises, so that nothing comes back
 * as a second sound, which would be like in a tube.
 */
export const ECHOES = { long: { fade: 0.3, rise: 0.05 }, short: { fade: 0.12, rise: 0.02 } } as const;
export type Echo = keyof typeof ECHOES;

/** The echo of a large, soft room, for one ear. Each ear has its own, which makes it wide. */
export function echoWave(of: Echo, rate: number, ear: 0 | 1): Float32Array<ArrayBuffer> {
  const { fade, rise } = ECHOES[of];
  const seconds = 5.3 * fade;
  const samples = new Float32Array(Math.ceil(seconds * rate));
  const next = seededNoise(2 + ear);
  const soft = lowpass(700, rate);
  let v = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = i / rate;
    v += (next() - v) * soft;
    samples[i] = v * (1 - Math.exp(-s / rise)) * Math.exp(-s / fade) * (1 - s / seconds);
  }
  return normalize(samples, 0.9);
}
