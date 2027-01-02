import { CONFIG } from '../../config.ts';
import { BALL_R, FIELD_HALF_X, FIELD_HALF_Y, S, type Team, TICK_RATE, toMm } from '../../core/index.ts';
import { type Echo, echo, type Knock, knock, KNOCKS, RECIPES, roll, SPEEDS, TAKES } from './ball-sounds.ts';
import type { Sound } from './ears.ts';
import { type Beat, beat, explosion } from './match-sounds.ts';
import type { Volume, VolumeOf } from './volume.ts';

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

interface Output {
  readonly context: AudioContext;
  /** All sounds go in here. */
  readonly mix: AudioNode;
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
  private volume: Volume = { ball: 0, effects: 0 };
  /** 1 if team 1 is on the left of the screen, else -1. */
  private side = 1;

  constructor() {
    const wake = () => {
      // Made now, so that the first hit does not wait for it.
      this.output ??= connect();
      if (!document.hidden) void this.output.context.resume();
    };
    for (const type of ['pointerdown', 'keydown'] as const) document.addEventListener(type, wake, true);
    // A hidden page draws nothing, so the roll would go on.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.output?.context.suspend();
      else void this.output?.context.resume();
    });
  }

  setVolume(volume: Volume): void {
    this.volume = volume;
  }

  /** A short sound, to hear how loud they are. */
  sample(of: VolumeOf): void {
    if (of === 'ball') this.play({ noise: 'row', speed: 3, x: 0 });
    else this.count('number');
  }

  /** The team whose side the player sees the table from. */
  setTeam(team: Team): void {
    this.side = team === 0 ? 1 : -1;
  }

  play = ({ noise, speed, x }: Sound): void => {
    const hard = Math.min(1, (speed - quietest) / (loudest - quietest));
    // The ear needs much more speed to hear twice as loud a hit.
    this.knock(noise, speed, 0.1 + 0.9 * Math.sqrt(hard), x);
  };

  /** The ball fell into the goal on this side of the table, which explodes. */
  goal(x: number): void {
    const { output } = this;
    if (output) this.start('effects', output.blast, 1, CONFIG.sound.goal, x, output.longEcho);
  }

  /** A number of the countdown, or the ball that drops after it. */
  count(beat: Beat): void {
    const { output } = this;
    if (output) this.start('effects', output.beats[beat], 1, CONFIG.sound.countdown, 0, output.hitEcho);
  }

  private knock(name: Knock, speed: number, loud: number, x: number): void {
    const { output } = this;
    if (!output) return;
    const { hitEcho, knocks } = output;
    const off = SPEEDS.map((other) => Math.abs(Math.log(speed / other)));
    const takes = knocks[name][off.indexOf(Math.min(...off))];
    const buffer = takes[Math.floor(Math.random() * takes.length)];
    this.start('ball', buffer, 0.97 + Math.random() * 0.06, loud * CONFIG.sound[name], x, hitEcho);
  }

  /** Plays a sound at this place of the table, in mm from the middle, and sends it into the echo. */
  private start(of: VolumeOf, buffer: AudioBuffer, playbackRate: number, loud: number, x: number, echo: AudioNode): void {
    if (document.hidden || this.volume[of] === 0) return;
    const { context, mix } = this.output!;
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate });
    const gain = new GainNode(context, { gain: loud * this.volume[of] ** 2 });
    source.connect(gain).connect(new StereoPannerNode(context, { pan: this.panOf(x) })).connect(mix);
    gain.connect(echo);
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
    const speed = state ? rollingSpeed(state) : 0;
    const share = Math.min(1, speed / FAST_ROLL);
    const loud = CONFIG.sound.roll * share ** 0.8 * this.volume.ball ** 2;
    roll.gain.gain.setTargetAtTime(loud, now, loud > roll.gain.gain.value ? SWELL : FADE);
    if (speed === 0) return;
    roll.source.playbackRate.setTargetAtTime(0.75 + 0.6 * share, now, SWELL);
    roll.pan.pan.setTargetAtTime(this.panOf(toMm(state![S.ballX])), now, SWELL);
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

function connect(): Output {
  const context = new AudioContext({ latencyHint: 'interactive' });
  // Keeps several hits at once from crackling.
  const mix = new DynamicsCompressorNode(context, { threshold: -8, ratio: 8, attack: 0.002, release: 0.08 });
  mix.connect(context.destination);
  const rate = context.sampleRate;
  const takes = (name: Knock, speed: number) =>
    Array.from({ length: TAKES }, (_, take) => bufferOf(context, knock(RECIPES[name], speed, take, rate)));
  const knocks = Object.fromEntries(KNOCKS.map((name) => [name, SPEEDS.map((speed) => takes(name, speed))])) as Output['knocks'];

  const source = new AudioBufferSourceNode(context, { buffer: bufferOf(context, roll(rate)), loop: true });
  const gain = new GainNode(context, { gain: 0 });
  const pan = new StereoPannerNode(context);
  source.connect(gain);
  gain.connect(pan).connect(new GainNode(context, { gain: DRY })).connect(mix);
  const echoOf = (of: Echo, loud: number) => {
    const ears = [echo(of, rate, 0), echo(of, rate, 1)];
    const buffer = context.createBuffer(2, ears[0].length, rate);
    ears.forEach((samples, ear) => buffer.copyToChannel(samples, ear));
    const node = new ConvolverNode(context, { buffer });
    node.connect(new GainNode(context, { gain: loud })).connect(mix);
    return node;
  };
  const longEcho = echoOf('roll', CONFIG.sound.rollEcho);
  gain.connect(longEcho);
  source.start();
  const beats = { number: bufferOf(context, beat('number', rate)), start: bufferOf(context, beat('start', rate)) };
  const blast = bufferOf(context, explosion(rate));
  return { context, mix, hitEcho: echoOf('hit', CONFIG.sound.hitEcho), longEcho, knocks, beats, blast, roll: { gain, pan, source } };
}
