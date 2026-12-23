import {
  createInput,
  createState,
  I,
  S,
  SITUATIONS,
  type SimState,
  SPIN_INPUT_TURN,
  step,
  TICK_RATE,
} from '../core/index.ts';
import { rowHolds } from './holds.ts';
import type { InputQueue } from './input/queue.ts';
import type { RodControls } from './input/rod-controls.ts';
import type { Settings } from './settings.ts';

const TICK_MS = 1000 / TICK_RATE;
/** After a longer stall (a hidden tab, a breakpoint) the lost time is skipped. */
const MAX_CATCH_UP_MS = 500;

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

  private readonly input = createInput();
  private situation: SimState;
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

  private freshSituation(): SimState {
    return createState(SITUATIONS[this.settings.situation].layout(this.settings.team));
  }

  private place(from: SimState): void {
    const { scoreBlack, scoreGreen } = S;
    const score = [this.state[scoreBlack], this.state[scoreGreen]];
    this.state = from.slice();
    this.state[scoreBlack] = score[0];
    this.state[scoreGreen] = score[1];
    this.before = this.state.slice();
    this.onPlaced(this.state);
  }

  start(now: number): void {
    this.running = true;
    this.clock = now;
    this.queue.clear();
    this.controls.release();
  }

  pause(): void {
    this.running = false;
    this.queue.clear();
    this.controls.release();
  }

  /** Puts everything back to the start of the chosen situation. */
  resetSituation(): void {
    this.situation = this.freshSituation();
    this.place(this.situation);
  }

  /** Makes the current moment the one that retry() returns to. */
  saveSituation(): void {
    this.situation = this.state.slice();
  }

  retry(): void {
    this.place(this.situation);
  }

  clearScore(): void {
    this.state[S.scoreBlack] = this.state[S.scoreGreen] = 0;
    this.resetSituation();
  }

  /** Runs every tick that is due and returns how far time is into the next one, 0 to 1. */
  advance(now: number): number {
    if (!this.running) return 1;
    if (now - this.clock > MAX_CATCH_UP_MS) this.clock = now - TICK_MS;
    while (this.clock + TICK_MS <= now) {
      this.clock += TICK_MS;
      this.liveTick();
    }
    return (now - this.clock) / TICK_MS;
  }

  private liveTick(): void {
    this.input.fill(0);
    this.sampleControls(this.clock);
    this.before.set(this.state);
    step(this.state, this.input);
    this.onTick(this.state);
  }

  private sampleControls(until: number): void {
    for (const event of this.queue.take(until)) this.controls.handle(event);
    this.controls.sample(
      {
        team: this.settings.team,
        unitsPerCount: (this.settings.sensitivity / 360) * SPIN_INPUT_TURN,
        mmPerCount: this.settings.slideSpeed,
        state: this.state,
      },
      this.input,
    );
    const holds = rowHolds(this.settings.team, this.settings.match, this.controls, this.state);
    for (let rod = 0; rod < holds.length; rod++) {
      if (holds[rod] !== 'free') this.input[rod * I.size + I.hold] = 1;
    }
  }
}
