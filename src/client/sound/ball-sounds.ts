// The sounds of a light ball on solid wood. They are computed here, so there are no sound files to load.
//
// Each hit starts like two billiard balls that meet: they push each other away within a third of a millisecond, and
// that jerk is the click. Below it lies a short thud, which gives it weight. Notes that stand out, gaps between them
// and quick echoes all sound like an empty tube, so there are none. High tones sound like glass, so the wood swallows
// them. A harder hit is shorter, and so brighter.

/** Radius of a billiard ball in metres, and the speed of sound in m/s. */
const RADIUS = 0.0286;
const SOUND = 343;
/** How long two balls touch when they meet at 1 m/s, in ms. */
const CONTACT = 0.3;

interface Recipe {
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
  /** Times in ms at which the ball hits, and how loud. */
  readonly beats?: readonly (readonly [ms: number, loud: number])[];
}

/** What the ball hits: a figure or a bar, a wall, the pitch, or the inside of the goal. */
export const KNOCKS = ['row', 'wall', 'ground', 'goal'] as const;
export type Knock = (typeof KNOCKS)[number];

export const RECIPES: Readonly<Record<Knock, Recipe>> = {
  /** A light ball on something solid all through: a hard start, and over at once. */
  row: { seconds: 0.12, contact: 1.42, size: 1.54, thud: [0.94, 0.57, 3.03], press: 1.4, snap: 0.12 },
  /** A thick wooden beam: lower and duller than a figure. */
  wall: { seconds: 0.14, contact: 1.88, size: 1.34, thud: [0.86, 0.56, 2.23], press: 1.4, snap: 0.1 },
  /** The stone under the cloth, which takes the edge off. */
  ground: { seconds: 0.12, contact: 1.58, size: 1.41, thud: [1.09, 0.56, 2.85], press: 1, snap: 0.1 },
  /** It drops into the goal, and settles. */
  goal: {
    seconds: 0.6, contact: 1.46, size: 1.27, thud: [0.6, 0.56, 1.9], press: 1.6, snap: 0,
    beats: [[0, 1], [130, 0.6], [220, 0.35], [280, 0.18]],
  },
};

/** The speeds in m/s that hits are made for. One in between takes the nearest. */
export const SPEEDS = [0.3, 1, 3, 8] as const;
/** Each of them is made this many times, a bit different, because no two hits are the same. */
export const TAKES = 4;

/** Numbers from -1 to 1 that are the same each time. */
function random(seed: number): () => number {
  let state = seed * 7919 + 7;
  return () => {
    state = (state * 48271) % 2147483647;
    return (state / 2147483647) * 2 - 1;
  };
}

/**
 * Wood swallows the tones above this, in Hz, at 1 m/s, and glass does not. A harder hit keeps a few more of them.
 */
const WOOD = 1500;

/** Share of the way to go in each sample, to leave out what is above this tone. */
const below = (hz: number, rate: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate);

/** Makes the loudest sample this loud. */
function level(samples: Float32Array<ArrayBuffer>, peak: number): Float32Array<ArrayBuffer> {
  const most = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  return samples.map((v) => (v * peak) / most);
}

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
  return level(samples, 1);
}

/** The tones of a thud, in Hz. */
const THUD = [110, 180, 300, 490, 800, 1300] as const;

/** Each tone is gone before the ear can find a note in it, and together they leave no gap, which would sound hollow. */
function solid([loud, swings, higher]: Recipe['thud'], next: () => number): number[][] {
  return THUD.map((usual) => {
    const hz = usual * higher * (1 + 0.05 * next());
    // Turned around, because the click would cancel a part of it otherwise.
    return [hz, -loud * (THUD[0] / usual) ** 0.4, (1000 * swings) / hz];
  });
}

/** The thud starts this many times higher, and falls to its place in about this many ms, which makes it pop like in a comic. */
const POP = 1.5;
const POP_MS = 3;

/** The sound of one hit at this speed in m/s. */
export function knock(recipe: Recipe, speed: number, take: number, rate: number): Float32Array<ArrayBuffer> {
  const { seconds, contact, size, thud, press, snap, beats = [[0, 1]] } = recipe;
  const samples = new Float32Array(Math.ceil(seconds * rate));
  const next = random(take + 1);
  for (const [start, strength] of beats) {
    const at = Math.round((start / 1000) * rate);
    const contactMs = CONTACT * contact * speed ** -0.2 * (1 + 0.08 * next());
    const jerk = click(contactMs, RADIUS * size, 0.75 + 0.25 * next(), rate);
    for (let i = 0; i < jerk.length && at + i < samples.length; i++) samples[at + i] += jerk[i] * strength * speed ** snap;
    const tones = solid(thud, next);
    for (let i = at; i < samples.length; i++) {
      const ms = ((i - at) / rate) * 1000;
      // The time as a tone that falls has lived it.
      const lived = ms + (POP - 1) * POP_MS * (1 - Math.exp(-ms / POP_MS));
      // The push gets through to the table as quickly as the balls touch.
      const through = strength * Math.min(1, ms / contactMs);
      for (const [hz, loud, fade] of tones) samples[i] += loud * Math.sin((2 * Math.PI * hz * lived) / 1000) * Math.exp(-ms / fade) * through;
    }
  }
  const soft = below(WOOD * speed ** snap, rate);
  const wood = [0, 0];
  for (let i = 0; i < samples.length; i++) {
    let v = Math.tanh(samples[i] * press);
    for (let k = 0; k < wood.length; k++) v = wood[k] += (v - wood[k]) * soft;
    samples[i] = v;
  }
  // It does not end with a jump.
  const end = 0.03 * rate;
  return level(samples.map((v, i) => v * Math.min(1, (samples.length - 1 - i) / end)), 0.9);
}

/** Seconds of the roll below. Long, so that nobody hears it repeat. */
const ROLL_SECONDS = 8;
/** The gusts in it: how often each comes back in that time, and how much it moves the tone and the loudness. */
const GUSTS = [[2, 0.11], [5, 0.08], [9, 0.05]] as const;

/**
 * The ball rolls with a soft rush, like wind: only low tones in slow gusts, without hiss and without grains. It can be repeated
 * without a gap. Played quicker it is higher, for a quicker ball.
 */
export function roll(rate: number): Float32Array<ArrayBuffer> {
  const length = ROLL_SECONDS * rate;
  const fade = Math.round(0.5 * rate);
  const next = random(1);
  const [low, even, soft] = [below(120, rate), below(14, rate), below(380, rate)];
  const raw = new Float32Array(length + fade);
  const [smooth, rest] = [[0, 0, 0, 0], [0, 0]];
  const calm = [0, 0];
  let strength = 0;
  // The first second only brings the filters to their usual strength.
  for (let i = -rate; i < raw.length; i++) {
    let gust = 1;
    for (const [times, much] of GUSTS) gust += much * Math.sin(2 * Math.PI * times * (i / length + times * 0.37));
    const high = below(270 * gust, rate);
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
  return level(samples, 0.9);
}

/**
 * The echo of the roll, and the shorter one of the hits, which come quickly one after another: the time in seconds in
 * which it fades to a third, and the time in which it rises, so that nothing comes back as a second sound, which would
 * be like in a tube.
 */
export const ECHOES = { roll: { fade: 0.3, rise: 0.05 }, hit: { fade: 0.12, rise: 0.02 } } as const;
export type Echo = keyof typeof ECHOES;

/** The echo of a large, soft room, for one ear. Each ear has its own, which makes it wide. */
export function echo(of: Echo, rate: number, ear: 0 | 1): Float32Array<ArrayBuffer> {
  const { fade, rise } = ECHOES[of];
  const seconds = 5.3 * fade;
  const samples = new Float32Array(Math.ceil(seconds * rate));
  const next = random(2 + ear);
  const soft = below(700, rate);
  let v = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = i / rate;
    v += (next() - v) * soft;
    samples[i] = v * (1 - Math.exp(-s / rise)) * Math.exp(-s / fade) * (1 - s / seconds);
  }
  return level(samples, 0.9);
}
