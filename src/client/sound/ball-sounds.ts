// The sounds of a billiard ball, made from how one makes them, so there are no sound files to load.
//
// Two billiard balls that meet hardly ring. They push each other away within a third of a millisecond, and that
// jerk is the click. What is heard around it is the heavy table below, and the room. A harder hit is shorter, and
// so brighter.

/** Radius of a billiard ball in metres, and the speed of sound in m/s. */
const RADIUS = 0.0286;
const SOUND = 343;
/** How long two balls touch when they meet at 1 m/s, in ms. */
const CONTACT = 0.3;

/** A tone in Hz, how loud it is beside the click, and how long it takes to fade to a third, in ms. */
type Tone = readonly [hz: number, loud: number, ms: number];

interface Recipe {
  readonly seconds: number;
  /** How many times as long as two balls the ball touches it. Longer is duller. */
  readonly contact: number;
  /** How many times as large as a billiard ball it sounds. Larger is lower. */
  readonly size?: number;
  /** How much the click grows beside the body with the speed: 0 is not at all. It makes hard hits snap. */
  readonly snap?: number;
  /** A solid thud below the click: how loud, and how many swings each of its tones lives. About one leaves no note. */
  readonly thud?: readonly [loud: number, swings: number];
  /** Above 0 it is pressed together, which makes it fuller. */
  readonly press?: number;
  /** The tones of the wood or stone that is hit. Few of them sound hollow. */
  readonly body: readonly Tone[];
  /** How loud the room answers. With 0 there are no echoes at all. */
  readonly room: number;
  /** Times in ms at which the ball hits, and how loud. */
  readonly beats?: readonly (readonly [ms: number, loud: number])[];
}

/** What the ball hits: a figure or a bar, a wall, the pitch, or the inside of the goal. */
export const KNOCKS = ['row', 'wall', 'ground', 'goal'] as const;
export type Knock = (typeof KNOCKS)[number];

export const RECIPES: Readonly<Record<Knock, Recipe>> = {
  /** A big, heavy ball on something solid all through: a hard start, a thud without a note, and over at once. */
  row: { seconds: 0.12, contact: 1.5, size: 1.6, thud: [0.7, 0.7], press: 1.4, snap: 0.18, body: [], room: 0 },
  /** The wooden edge of the table. */
  wall: { seconds: 0.35, contact: 3, body: [[145, 0.5, 30], [290, 0.45, 18], [560, 0.3, 10], [980, 0.15, 5]], room: 0.045 },
  /** The stone under the cloth. */
  ground: { seconds: 0.25, contact: 2.2, body: [[120, 0.5, 22], [310, 0.25, 9]], room: 0.03 },
  /** It drops into the pocket, and clicks against the balls that lie there. */
  goal: {
    seconds: 1, contact: 1.3, body: [[95, 0.5, 45], [210, 0.4, 26], [430, 0.2, 12]], room: 0.06,
    beats: [[0, 0.8], [120, 1], [205, 0.5], [262, 0.28], [300, 0.15]],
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
function solid(loud: number, swings: number, next: () => number): number[][] {
  if (loud === 0) return [];
  return THUD.map((usual) => {
    const hz = usual * (1 + 0.05 * next());
    // Turned around, because the click would cancel a part of it otherwise.
    return [hz, -loud * (THUD[0] / usual) ** 0.12, (1000 * swings) / hz];
  });
}

/** The sound of one hit at this speed in m/s. */
export function knock(recipe: Recipe, speed: number, take: number, rate: number): Float32Array<ArrayBuffer> {
  const { seconds, contact, size = 1, thud: [thudLoud, swings] = [0, 1], press = 0, snap = 0, body, room, beats = [[0, 1]] } = recipe;
  const samples = new Float32Array(Math.ceil(seconds * rate));
  const next = random(take + 1);
  const dull = below(3200, rate);
  for (const [start, strength] of beats) {
    const at = Math.round((start / 1000) * rate);
    const contactMs = CONTACT * contact * speed ** -0.2 * (1 + 0.08 * next());
    const jerk = click(contactMs, RADIUS * size, 0.75 + 0.25 * next(), rate);
    const add = (ms: number, loud: number) => {
      const from = at + Math.round((ms / 1000) * rate);
      for (let i = 0; i < jerk.length && from + i < samples.length; i++) samples[from + i] += jerk[i] * loud * strength * speed ** snap;
    };
    add(0, 1);
    // The table throws it back at once, the walls of the room later.
    if (room > 0) for (const [ms, loud] of [[1.3, 0.3], [3.4, -0.16], [7.9, 0.1], [12.7, -0.07], [19.1, 0.05]]) add(ms * (1 + 0.15 * next()), loud);
    const tones = [...body.map(([hz, loud, ms]) => [hz * (1 + 0.03 * next()), loud, ms]), ...solid(thudLoud, swings, next)];
    let echo = 0;
    for (let i = at; i < samples.length; i++) {
      const ms = ((i - at) / rate) * 1000;
      echo += (next() - echo) * dull;
      let v = echo * room * Math.min(1, ms / 6) * Math.exp(-ms / 55);
      // The push gets through to the table as quickly as the balls touch.
      for (const [hz, loud, fade] of tones) v += loud * Math.sin((2 * Math.PI * hz * ms) / 1000) * Math.exp(-ms / fade) * Math.min(1, ms / contactMs);
      samples[i] += v * strength;
    }
  }
  if (press > 0) for (let i = 0; i < samples.length; i++) samples[i] = Math.tanh(samples[i] * press);
  // It does not end with a jump.
  const end = 0.03 * rate;
  return level(samples.map((v, i) => v * Math.min(1, (samples.length - 1 - i) / end)), 0.9);
}

/** Seconds of the roll below. */
const ROLL_SECONDS = 4;

/**
 * The ball rolls with a soft rush, like wind: only low tones, without hiss and without grains. It can be repeated
 * without a gap. Played quicker it is higher, for a quicker ball.
 */
export function roll(rate: number): Float32Array<ArrayBuffer> {
  const length = ROLL_SECONDS * rate;
  const fade = Math.round(0.5 * rate);
  const next = random(1);
  const [high, low, even, soft] = [below(300, rate), below(140, rate), below(12, rate), below(450, rate)];
  const raw = new Float32Array(length + fade);
  const [smooth, rest] = [[0, 0, 0, 0], [0, 0]];
  const calm = [0, 0];
  let strength = 0;
  // The first second only brings the filters to their usual strength.
  for (let i = -rate; i < raw.length; i++) {
    let v = next();
    for (let k = 0; k < smooth.length; k++) v = smooth[k] += (v - smooth[k]) * high;
    for (let k = 0; k < rest.length; k++) v -= rest[k] += (v - rest[k]) * low;
    // Noise flutters. Most of that is evened out, so that it flows.
    strength += (v * v - strength) * even;
    v /= (strength + 1e-12) ** 0.4;
    for (let k = 0; k < calm.length; k++) v = calm[k] += (v - calm[k]) * soft;
    if (i >= 0) raw[i] = v;
  }
  const samples = raw.slice(0, length);
  for (let i = 0; i < fade; i++) samples[i] = raw[i] * Math.sqrt(i / fade) + raw[length + i] * Math.sqrt(1 - i / fade);
  return level(samples, 0.9);
}
