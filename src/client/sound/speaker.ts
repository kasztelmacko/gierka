import { CONFIG } from '../../config.ts';
import { attackSign, BALL_R, FIELD_HALF_X, FIELD_HALF_Y, S, type Team, TICK_RATE, toMm } from '../../core/index.ts';
import { type Echo, SPEEDS } from './ball-waves.ts';
import type { CountdownBeat } from './effect-waves.ts';
import type { BallHit } from './hit-finder.ts';
import type { SoundSet } from './sound-set.ts';
import type { SoundGroup, Volumes } from './volumes.ts';

const LOUDNESS = CONFIG.sound;
/** How far to the side a sound at the end of the table comes from, where 1 is only one ear. */
const WIDTH = 0.45;
/** The roll swells after the ball in about this time, in seconds, and fades in the longer one, so that it never jumps. */
const SWELL = 0.12;
const FADE = 0.3;
/** How loud the roll is beside its echo. */
const ROLL_BESIDE_ECHO = 0.7;
/** A ball this far above the pitch, in mm, does not roll. */
const LIFTED = 1;
/** From this speed on, in m/s, the roll is at its loudest. */
const FAST_ROLL = 4;

/** What a sound is played with, besides its samples. */
interface Playing {
  readonly group: SoundGroup;
  readonly loudness: number;
  /** None if it is left out. */
  readonly echo?: Echo;
  /** Where on the table, in mm from the middle. */
  readonly x?: number;
  /** How many times as quick, and so as high. */
  readonly quicker?: number;
}

/** Plays the sounds of the game. Browsers allow it only after the first click or key. */
export class Speaker {
  private context: AudioContext | null = null;
  /** Null until the sounds are made, a moment after the first click. Nothing is heard before. */
  private mixer: Mixer | null = null;
  private volumes: Volumes = { ball: 0, effects: 0 };
  /** 1 if team 1 is on the left of the screen, else -1. */
  private side = 1;

  constructor() {
    const wake = () => {
      this.context ??= this.open();
      if (!document.hidden) void this.context.resume();
    };
    for (const type of ['pointerdown', 'keydown'] as const) document.addEventListener(type, wake, true);
    // A hidden page draws nothing, so the roll would go on.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.context?.suspend();
      else void this.context?.resume();
    });
  }

  setVolumes(volumes: Volumes): void {
    this.volumes = volumes;
  }

  /** The team whose side the player sees the table from. */
  setTeam(team: Team): void {
    this.side = team === 0 ? 1 : -1;
  }

  /** A short sound of this group, to hear how loud it is. */
  preview(group: SoundGroup): void {
    if (group === 'ball') this.hit({ surface: 'row', speed: 3, at: [0, 0, 0] });
    else this.countdown('number');
  }

  hit = ({ surface, speed, at: [x] }: Pick<BallHit, 'surface' | 'speed' | 'at'>): void => {
    if (!this.mixer) return;
    const off = SPEEDS.map((other) => Math.abs(Math.log(speed / other)));
    const variants = this.mixer.hits[surface][off.indexOf(Math.min(...off))];
    const { quietest, loudest } = LOUDNESS;
    const hard = Math.min(1, (speed - quietest) / (loudest - quietest));
    this.play(variants[Math.floor(Math.random() * variants.length)], {
      group: 'ball',
      // The ear needs much more speed to hear twice as loud a hit.
      loudness: LOUDNESS[surface] * (0.1 + 0.9 * Math.sqrt(hard)),
      echo: 'short',
      x,
      quicker: 0.97 + Math.random() * 0.06,
    });
  };

  /** The ball hits the net of the goal that this team scored in. It has no echo, which would make it boom. */
  goal(scorer: Team): void {
    const x = attackSign(scorer) * FIELD_HALF_X;
    if (this.mixer) this.play(this.mixer.net, { group: 'effects', loudness: LOUDNESS.goal, x });
  }

  /** A number of the countdown, or the ball that drops after it. */
  countdown(beat: CountdownBeat): void {
    if (this.mixer) this.play(this.mixer.countdown[beat], { group: 'effects', loudness: LOUDNESS.countdown, echo: 'short' });
  }

  /** Lets the roll follow the ball. Runs whenever the page draws, with the match, or null if the ball is not in play. */
  followBall(state: ArrayLike<number> | null): void {
    if (!this.mixer) return;
    const { context, roll } = this.mixer;
    const now = context.currentTime;
    const speed = state ? rollingSpeed(state) : 0;
    const share = Math.min(1, speed / FAST_ROLL);
    const loudness = LOUDNESS.roll * share ** 0.8 * this.gainOf('ball');
    roll.gain.gain.setTargetAtTime(loudness, now, loudness > roll.gain.gain.value ? SWELL : FADE);
    if (speed === 0) return;
    roll.source.playbackRate.setTargetAtTime(0.75 + 0.6 * share, now, SWELL);
    roll.pan.pan.setTargetAtTime(this.panOf(toMm(state![S.ballX])), now, SWELL);
  }

  private open(): AudioContext {
    const context = new AudioContext({ latencyHint: 'interactive' });
    const worker = new Worker(new URL('./sound-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<SoundSet>) => {
      this.mixer = connect(context, data);
      worker.terminate();
    };
    worker.postMessage(context.sampleRate);
    return context;
  }

  private play(buffer: AudioBuffer, { group, loudness, echo, x = 0, quicker = 1 }: Playing): void {
    if (document.hidden || this.volumes[group] === 0) return;
    const { context, output, echoes } = this.mixer!;
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate: quicker });
    const gain = new GainNode(context, { gain: loudness * this.gainOf(group) });
    source.connect(gain).connect(new StereoPannerNode(context, { pan: this.panOf(x) })).connect(output);
    if (echo) gain.connect(echoes[echo]);
    source.start();
  }

  /** Squared, because the ear hears half the strength as much more than half as loud. */
  private gainOf(group: SoundGroup): number {
    return this.volumes[group] ** 2;
  }

  private panOf(x: number): number {
    return Math.max(-1, Math.min(1, x / FIELD_HALF_X)) * WIDTH * this.side;
  }
}

/** Speed of the ball on the pitch in m/s, or 0 if it flies or is not there. */
function rollingSpeed(state: ArrayLike<number>): number {
  const lifted = toMm(state[S.ballZ]) - BALL_R > LIFTED;
  const away = Math.abs(toMm(state[S.ballX])) > FIELD_HALF_X || Math.abs(toMm(state[S.ballY])) > FIELD_HALF_Y;
  if (lifted || away || state[S.goalTimer] > 0) return 0;
  return (Math.hypot(toMm(state[S.ballVX]), toMm(state[S.ballVY])) * TICK_RATE) / 1000;
}

type Mixer = ReturnType<typeof connect>;

/** Gets all sounds ready to be played, and starts the roll, which is silent until the ball moves. */
function connect(context: AudioContext, sounds: SoundSet) {
  /** With one wave for each ear, or a single one for both. */
  const bufferOf = (...ears: Float32Array<ArrayBuffer>[]) => {
    const buffer = context.createBuffer(ears.length, ears[0].length, context.sampleRate);
    ears.forEach((wave, ear) => buffer.copyToChannel(wave, ear));
    return buffer;
  };
  const hitsOn = (speeds: Float32Array<ArrayBuffer>[][]) => speeds.map((variants) => variants.map((wave) => bufferOf(wave)));

  // All sounds go in here. It keeps several hits at once from crackling.
  const output = new DynamicsCompressorNode(context, { threshold: -8, ratio: 8, attack: 0.002, release: 0.08 });
  output.connect(context.destination);

  /** What goes in here comes back as an echo. */
  const echoOf = (of: Echo, loudness: number) => {
    const echo = new ConvolverNode(context, { buffer: bufferOf(...sounds.echoes[of]) });
    echo.connect(new GainNode(context, { gain: loudness })).connect(output);
    return echo;
  };
  const echoes: Record<Echo, AudioNode> = { long: echoOf('long', LOUDNESS.longEcho), short: echoOf('short', LOUDNESS.shortEcho) };

  const source = new AudioBufferSourceNode(context, { buffer: bufferOf(sounds.roll), loop: true });
  const gain = new GainNode(context, { gain: 0 });
  const pan = new StereoPannerNode(context);
  source.connect(gain).connect(pan).connect(new GainNode(context, { gain: ROLL_BESIDE_ECHO })).connect(output);
  gain.connect(echoes.long);
  source.start();

  return {
    context,
    output,
    echoes,
    hits: { row: hitsOn(sounds.hits.row), wall: hitsOn(sounds.hits.wall), post: hitsOn(sounds.hits.post), ground: hitsOn(sounds.hits.ground) },
    countdown: { number: bufferOf(sounds.countdown.number), start: bufferOf(sounds.countdown.start) },
    net: bufferOf(sounds.net),
    roll: { source, gain, pan },
  };
}
