import { CONFIG } from '../../config.ts';
import { BALL_R, FIELD_HALF_X, FIELD_HALF_Y, S, type Team, TICK_RATE, toMm } from '../../core/index.ts';
import { type Echo, echo, type Knock, knock, KNOCKS, RECIPES, roll, SPEEDS, TAKES } from './ball-sounds.ts';
import type { Sound } from './ears.ts';
import { type Beat, beat, explosion } from './match-sounds.ts';

const { quietest, loudest } = CONFIG.sound;
/** How far to the side a sound at the end of the table comes from, where 1 is only one ear. */
const WIDTH = 0.45;
/** The roll swells after the ball in about this time, in seconds, and fades in the longer one, so that it never jumps. */
const SWELL = 0.12;
const FADE = 0.3;
/** How loud the roll is beside its echo. */
const DRY = 0.7;
/** A ball this far above the pitch, in mm, does not roll. */
const LIFTED = 1;
/** From this speed on, in m/s, the roll is at its loudest. */
const FAST_ROLL = 4;
/** To hear in the settings what the game sounds like. */
export const SAMPLES = ['soft hit', 'hard hit', 'wall', 'rolling', 'countdown', 'goal'] as const;
export type Sample = (typeof SAMPLES)[number];
/** The ball of the sample rolls out from this speed, in m/s, in this many seconds. */
const SAMPLE_ROLL = 2.5;
const SAMPLE_SECONDS = 2.5;

interface Output {
  readonly context: AudioContext;
  readonly master: GainNode;
  /** What goes in here comes back as the echo of a hit, or as the longer one of the roll. */
  readonly hitEcho: AudioNode;
  readonly longEcho: AudioNode;
  /** All takes of each hit, one list for each of the speeds. */
  readonly knocks: Readonly<Record<Knock, AudioBuffer[][]>>;
  readonly beats: Readonly<Record<Beat, AudioBuffer>>;
  readonly blast: AudioBuffer;
  readonly roll: { gain: GainNode; pan: StereoPannerNode; source: AudioBufferSourceNode };
}

/** Plays the sounds of the game. Browsers allow it only after the first click or key. */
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
    else if (sample === 'countdown') {
      const { countFrom, countStep } = CONFIG.match;
      for (let i = 0; i < countFrom; i++) this.count('number', i * countStep);
      this.count('start', countFrom * countStep);
    }
    else if (this.output) this.sampleEnd = this.output.context.currentTime + SAMPLE_SECONDS;
  }

  play = ({ noise, speed, x }: Sound): void => {
    const hard = Math.min(1, (speed - quietest) / (loudest - quietest));
    // The ear needs much more speed to hear twice as loud a hit.
    this.knock(noise, speed, 0.1 + 0.9 * Math.sqrt(hard), x);
  };

  /** The ball fell into the goal on this side of the table, which explodes. */
  goal(x: number): void {
    const { output } = this;
    if (output) this.start(output.blast, 1, CONFIG.sound.goal, x, output.longEcho);
  }

  /** A number of the countdown, or the ball that drops after it, in this many seconds. */
  count(beat: Beat, wait = 0): void {
    const { output } = this;
    if (output) this.start(output.beats[beat], 1, CONFIG.sound.countdown, 0, null, wait);
  }

  private knock(name: Knock, speed: number, loud: number, x: number): void {
    const { output } = this;
    if (!output) return;
    const { hitEcho, knocks } = output;
    const off = SPEEDS.map((other) => Math.abs(Math.log(speed / other)));
    const takes = knocks[name][off.indexOf(Math.min(...off))];
    const buffer = takes[Math.floor(Math.random() * takes.length)];
    this.start(buffer, 0.97 + Math.random() * 0.06, loud * CONFIG.sound[name], x, hitEcho);
  }

  /** Plays a sound at this place of the table, in mm from the middle, and sends it into an echo, if it has one. */
  private start(buffer: AudioBuffer, playbackRate: number, loud: number, x: number, echo: AudioNode | null, wait = 0): void {
    if (document.hidden || this.volume === 0) return;
    const { context, master } = this.output!;
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate });
    const gain = new GainNode(context, { gain: loud });
    source.connect(gain).connect(new StereoPannerNode(context, { pan: this.panOf(x) })).connect(master);
    if (echo) gain.connect(echo);
    source.start(context.currentTime + wait);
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
    const loud = CONFIG.sound.roll * share ** 0.8;
    roll.gain.gain.setTargetAtTime(loud, now, loud > roll.gain.gain.value ? SWELL : FADE);
    if (speed === 0) return;
    roll.source.playbackRate.setTargetAtTime(0.75 + 0.6 * share, now, SWELL);
    roll.pan.pan.setTargetAtTime(sample > 0 ? 0 : this.panOf(toMm(state![S.ballX])), now, SWELL);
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
  const gain = new GainNode(context, { gain: 0 });
  const pan = new StereoPannerNode(context);
  source.connect(gain);
  gain.connect(pan).connect(new GainNode(context, { gain: DRY })).connect(master);
  const echoOf = (of: Echo, loud: number) => {
    const ears = [echo(of, rate, 0), echo(of, rate, 1)];
    const buffer = context.createBuffer(2, ears[0].length, rate);
    ears.forEach((samples, ear) => buffer.copyToChannel(samples, ear));
    const node = new ConvolverNode(context, { buffer });
    node.connect(new GainNode(context, { gain: loud })).connect(master);
    return node;
  };
  const longEcho = echoOf('roll', CONFIG.sound.rollEcho);
  gain.connect(longEcho);
  source.start();
  const beats = { number: bufferOf(context, beat('number', rate)), start: bufferOf(context, beat('start', rate)) };
  const blast = bufferOf(context, explosion(rate));
  return { context, master, hitEcho: echoOf('hit', CONFIG.sound.hitEcho), longEcho, knocks, beats, blast, roll: { gain, pan, source } };
}
