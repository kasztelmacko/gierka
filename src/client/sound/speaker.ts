import { CONFIG } from '../../config.ts';
import { BALL_R, FIELD_HALF_X, FIELD_HALF_Y, S, type Team, TICK_RATE, toMm } from '../../core/index.ts';
import { type Knock, knock, KNOCKS, RECIPES, roll, SPEEDS, TAKES } from './ball-sounds.ts';
import type { Sound } from './ears.ts';

const { quietest, loudest } = CONFIG.sound;
/** How far to the side a sound at the end of the table comes from, where 1 is only one ear. */
const WIDTH = 0.45;
/** The roll follows the ball in about this time, in seconds. */
const FOLLOW = 0.03;
/** A ball this far above the pitch, in mm, does not roll. */
const LIFTED = 1;
/** From this speed on, in m/s, the roll is at its loudest. */
const FAST_ROLL = 4;
/** A ball drops into the goal at about this speed, in m/s. */
const DROP = 1;
/** The table under a rolling ball: the tones it hums with, in Hz, how sharply, and how loud. It lets little through. */
const TABLE = [[140, 1.2, 4], [340, 1.4, 2.8], [950, 0.8, 0.9]] as const;

/** To hear in the settings what the ball is like. */
export const SAMPLES = ['soft hit', 'hard hit', 'wall', 'rolling', 'goal'] as const;
export type Sample = (typeof SAMPLES)[number];
/** The ball of the sample rolls out from this speed, in m/s, in this many seconds. */
const SAMPLE_ROLL = 2.5;
const SAMPLE_SECONDS = 2.5;

interface Output {
  readonly context: AudioContext;
  readonly master: GainNode;
  /** All takes of each hit, one list for each of the speeds. */
  readonly knocks: Readonly<Record<Knock, AudioBuffer[][]>>;
  readonly roll: { gain: GainNode; filter: BiquadFilterNode; pan: StereoPannerNode; source: AudioBufferSourceNode };
}

/** Plays the sounds of the ball. Browsers allow it only after the first click or key. */
export class Speaker {
  private output: Output | null = null;
  private volume = 0;
  /** 1 if team 1 is on the left of the screen, else -1. */
  private side = 1;
  /** When the rolling sample is over, on the clock of the output. */
  private sampleEnd = 0;

  constructor() {
    const wake = () => {
      // Made now, so that the first hit does not wait for it.
      this.output ??= connect(this.volume);
      if (!document.hidden) void this.output.context.resume();
    };
    for (const type of ['pointerdown', 'keydown'] as const) document.addEventListener(type, wake, true);
    // A hidden page draws nothing, so the roll would go on.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.output?.context.suspend();
      else void this.output?.context.resume();
    });
  }

  /** From 0 for silence to 1. */
  setVolume(volume: number): void {
    this.volume = volume;
    if (this.output) this.output.master.gain.value = volume * volume;
  }

  /** The team whose side the player sees the table from. */
  setTeam(team: Team): void {
    this.side = team === 0 ? 1 : -1;
  }

  sample(sample: Sample): void {
    this.sampleEnd = 0;
    if (sample === 'soft hit') this.play({ noise: 'row', speed: 0.5, x: 0 });
    else if (sample === 'hard hit') this.play({ noise: 'row', speed: 5, x: 0 });
    else if (sample === 'wall') this.play({ noise: 'wall', speed: 2.5, x: 0 });
    else if (sample === 'goal') this.goal(0);
    else if (this.output) this.sampleEnd = this.output.context.currentTime + SAMPLE_SECONDS;
  }

  play = ({ noise, speed, x }: Sound): void => {
    const hard = Math.min(1, (speed - quietest) / (loudest - quietest));
    // The ear needs much more speed to hear twice as loud a hit.
    this.knock(noise, speed, 0.1 + 0.9 * Math.sqrt(hard), x);
  };

  /** The ball fell into the goal on this side of the table. */
  goal(x: number): void {
    this.knock('goal', DROP, 1, x);
  }

  private knock(name: Knock, speed: number, loud: number, x: number): void {
    const { output } = this;
    if (!output || output.context.state === 'closed' || document.hidden || this.volume === 0) return;
    const { context, master, knocks } = output;
    const off = SPEEDS.map((other) => Math.abs(Math.log(speed / other)));
    const takes = knocks[name][off.indexOf(Math.min(...off))];
    const source = new AudioBufferSourceNode(context, {
      buffer: takes[Math.floor(Math.random() * takes.length)],
      playbackRate: 0.97 + Math.random() * 0.06,
    });
    const gain = new GainNode(context, { gain: loud * CONFIG.sound[name] });
    source.connect(gain).connect(new StereoPannerNode(context, { pan: this.panOf(x) })).connect(master);
    source.start();
  }

  private panOf(x: number): number {
    return Math.max(-1, Math.min(1, x / FIELD_HALF_X)) * WIDTH * this.side;
  }

  /** Runs whenever the page draws, with the match, or null if the ball is not in play. */
  frame(state: ArrayLike<number> | null): void {
    if (!this.output) return;
    const { context, roll } = this.output;
    const now = context.currentTime;
    const sample = Math.max(0, this.sampleEnd - now) / SAMPLE_SECONDS;
    const speed = sample > 0 ? SAMPLE_ROLL * sample : state ? rollingSpeed(state) : 0;
    const share = Math.min(1, speed / FAST_ROLL);
    roll.gain.gain.setTargetAtTime(CONFIG.sound.roll * share ** 0.8, now, FOLLOW);
    if (speed === 0) return;
    roll.filter.frequency.setTargetAtTime(500 + 2500 * share, now, FOLLOW);
    roll.source.playbackRate.setTargetAtTime(Math.min(FAST_ROLL, Math.max(0.1, speed)), now, FOLLOW);
    roll.pan.pan.setTargetAtTime(sample > 0 ? 0 : this.panOf(toMm(state![S.ballX])), now, FOLLOW);
  }
}

/** Speed of the ball on the pitch in m/s, or 0 if it flies or is not there. */
function rollingSpeed(state: ArrayLike<number>): number {
  const lifted = toMm(state[S.ballZ]) - BALL_R > LIFTED;
  const away = Math.abs(toMm(state[S.ballX])) > FIELD_HALF_X || Math.abs(toMm(state[S.ballY])) > FIELD_HALF_Y;
  if (lifted || away || state[S.goalTimer] > 0) return 0;
  return (Math.hypot(toMm(state[S.ballVX]), toMm(state[S.ballVY])) * TICK_RATE) / 1000;
}

function bufferOf(context: BaseAudioContext, samples: Float32Array<ArrayBuffer>): AudioBuffer {
  const buffer = context.createBuffer(1, samples.length, context.sampleRate);
  buffer.copyToChannel(samples, 0);
  return buffer;
}

function connect(volume: number): Output {
  const context = new AudioContext({ latencyHint: 'interactive' });
  const master = new GainNode(context, { gain: volume * volume });
  // Keeps several hits at once from crackling.
  master.connect(new DynamicsCompressorNode(context, { threshold: -8, ratio: 8, attack: 0.002, release: 0.08 })).connect(context.destination);
  const rate = context.sampleRate;
  const takes = (name: Knock, speed: number) =>
    Array.from({ length: TAKES }, (_, take) => bufferOf(context, knock(RECIPES[name], speed, take, rate)));
  const knocks = Object.fromEntries(KNOCKS.map((name) => [name, SPEEDS.map((speed) => takes(name, speed))])) as Output['knocks'];

  const source = new AudioBufferSourceNode(context, { buffer: bufferOf(context, roll(rate)), loop: true });
  const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: 500 });
  const gain = new GainNode(context, { gain: 0 });
  const pan = new StereoPannerNode(context);
  for (const [frequency, Q, loud] of TABLE) {
    source.connect(new BiquadFilterNode(context, { type: 'bandpass', frequency, Q })).connect(new GainNode(context, { gain: loud })).connect(filter);
  }
  filter.connect(gain).connect(pan).connect(master);
  source.start();
  return { context, master, knocks, roll: { gain, filter, pan, source } };
}
