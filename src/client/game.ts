import {
  createInput,
  createState,
  hashState,
  patternOpponent,
  Playback,
  type Recording,
  Recorder,
  S,
  SITUATIONS,
  type SimState,
  SPIN_INPUT_TURN,
  step,
  TICK_RATE,
} from '../core/index.ts';
import type { InputQueue } from './input/queue.ts';
import type { RodControls } from './input/rod-controls.ts';
import type { Settings } from './settings.ts';

const TICK_MS = 1000 / TICK_RATE;
/** After a longer stall (a hidden tab, a breakpoint) the lost time is skipped. */
const MAX_CATCH_UP_MS = 500;
const REPLAY_END_HOLD_MS = 700;

export interface ReplayOutcome {
  readonly recording: Recording;
  readonly finalHash: string;
}

/**
 * Runs the simulation at its fixed rate against the wall clock. This is the only
 * place where real time meets the simulation, and it only decides how many ticks
 * to run and which input events belong to each.
 */
export class Game {
  state: SimState;
  /** The state one tick earlier, for interpolation. */
  before: SimState;
  onTick: (state: SimState) => void = () => {};
  onPlaced: (state: SimState) => void = () => {};
  onReplayEnd: (outcome: ReplayOutcome) => void = () => {};

  private readonly input = createInput();
  private readonly recorder = new Recorder();
  private situation: SimState;
  private live: { state: SimState; before: SimState } | null = null;
  private playback: Playback | null = null;
  private replayEndedAt = 0;
  private clock = 0;
  private running = false;

  constructor(
    private readonly queue: InputQueue,
    private readonly settings: Settings,
    private readonly controls: RodControls,
  ) {
    this.situation = this.freshSituation();
    this.state = this.situation.slice();
    this.before = this.state.slice();
    this.place(this.situation);
  }

  get replaying(): boolean {
    return this.playback !== null;
  }

  private freshSituation(): SimState {
    const layout = SITUATIONS[this.settings.situation].layout(this.settings.team);
    return createState({ ...layout, slideAccel: this.settings.rowAcceleration });
  }

  /**
   * Takes the row acceleration setting into the running game. A change starts the
   * recording afresh, because a recording keeps the setting of its start state.
   */
  applySettings(): void {
    const slideAccel = this.settings.rowAcceleration ? 1 : 0;
    if (this.state[S.slideAccel] === slideAccel) return;
    this.state[S.slideAccel] = slideAccel;
    this.recorder.begin(this.state);
  }

  private place(from: SimState): void {
    const { scoreBlack, scoreGreen } = S;
    const score = [this.state[scoreBlack], this.state[scoreGreen]];
    this.state = from.slice();
    this.state[scoreBlack] = score[0];
    this.state[scoreGreen] = score[1];
    this.state[S.slideAccel] = this.settings.rowAcceleration ? 1 : 0;
    this.before = this.state.slice();
    this.recorder.begin(this.state);
    this.onPlaced(this.state);
  }

  start(now: number): void {
    this.running = true;
    this.clock = now;
    this.queue.clear();
    this.controls.release();
    this.applySettings();
  }

  pause(): void {
    this.running = false;
    this.stopReplay();
    this.queue.clear();
    this.controls.release();
  }

  /** Puts everything back to the start of the chosen situation. */
  resetSituation(): void {
    this.stopReplay();
    this.situation = this.freshSituation();
    this.place(this.situation);
  }

  /** Makes the current moment the one that retry() returns to. */
  saveSituation(): void {
    this.stopReplay();
    this.situation = this.state.slice();
  }

  retry(): void {
    this.stopReplay();
    this.place(this.situation);
  }

  clearScore(): void {
    this.stopReplay();
    this.state[S.scoreBlack] = this.state[S.scoreGreen] = 0;
    this.resetSituation();
  }

  lastShot(): Recording | null {
    return this.recorder.lastShot();
  }

  /** Shows the last shot again. Play goes on afterwards from where it stopped. */
  replayLastShot(): boolean {
    this.stopReplay();
    const recording = this.recorder.lastShot();
    if (!recording) return false;
    this.live = { state: this.state, before: this.before };
    this.playback = new Playback(recording);
    this.state = this.playback.state;
    this.before = this.state.slice();
    this.replayEndedAt = 0;
    this.onPlaced(this.state);
    return true;
  }

  stopReplay(): void {
    if (!this.live) return;
    ({ state: this.state, before: this.before } = this.live);
    this.live = null;
    this.playback = null;
    this.onPlaced(this.state);
  }

  /** Runs every tick that is due and returns how far time is into the next one, 0 to 1. */
  advance(now: number): number {
    if (!this.running) return 1;
    if (now - this.clock > MAX_CATCH_UP_MS) this.clock = now - TICK_MS;
    if (this.playback) return this.advanceReplay(this.playback, now);
    while (this.clock + TICK_MS <= now) {
      this.clock += TICK_MS;
      this.liveTick();
    }
    return (now - this.clock) / TICK_MS;
  }

  private liveTick(): void {
    this.input.fill(0);
    this.sampleControls(this.clock);
    if (this.settings.opponent === 'pattern') {
      patternOpponent(this.state, this.settings.team === 0 ? 1 : 0, this.input);
    }
    this.before.set(this.state);
    step(this.state, this.input);
    this.recorder.push(this.input, this.state);
    this.onTick(this.state);
  }

  private sampleControls(until: number): void {
    for (const event of this.queue.take(until)) this.controls.handle(event);
    this.controls.sample(
      {
        team: this.settings.team,
        unitsPerCount: (this.settings.sensitivity / 360) * SPIN_INPUT_TURN,
      },
      this.input,
    );
  }

  private advanceReplay(playback: Playback, now: number): number {
    // Keeps track of held keys, and throws away movement made during the replay.
    this.sampleControls(now);
    const tickMs = TICK_MS / this.settings.replaySpeed;
    while (this.clock + tickMs <= now && !playback.done) {
      this.clock += tickMs;
      this.before.set(this.state);
      playback.step();
      this.onTick(this.state);
    }
    if (!playback.done) return (now - this.clock) / tickMs;
    this.clock = now;
    if (this.replayEndedAt === 0) {
      this.replayEndedAt = now;
      this.onReplayEnd({
        recording: playback.recording,
        finalHash: hashState(playback.state),
      });
    } else if (now - this.replayEndedAt > REPLAY_END_HOLD_MS) {
      this.stopReplay();
    }
    return 1;
  }
}
