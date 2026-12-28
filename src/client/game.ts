import { createInput, createState, S, START_LAYOUT, step, team_1, TICK_RATE, tossBall } from '../core/index.ts';
import type { InputQueue } from './input/queue.ts';
import type { RodControls } from './input/rod-controls.ts';
import { mmPerCount } from './input/sensitivity.ts';
import type { Settings } from './settings.ts';

const TICK_MS = 1000 / TICK_RATE;
/** After a longer stall (a hidden tab, a breakpoint) the lost time is skipped. */
const MAX_CATCH_UP_MS = 500;

/**
 * The table for practice, where the player has team 1. Runs the simulation at its fixed rate against the wall clock. This is the only
 * place where real time meets the simulation, and it only decides how many ticks
 * to run and which input events belong to each.
 */
export class Game {
  state = createState(START_LAYOUT);
  /** The state one tick earlier, for interpolation. */
  before = createState(START_LAYOUT);

  private readonly input = createInput();
  private clock = 0;
  private running = false;

  constructor(
    private readonly queue: InputQueue,
    private readonly settings: Pick<Settings, 'mouseSensitivity'>,
    private readonly controls: RodControls,
  ) {}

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

  /** Puts the ball back on the team_1 middle attacker and every rod upright, but keeps the score. */
  reset(): void {
    const last = this.state;
    this.state = createState(START_LAYOUT);
    this.state[S.score_team_1] = last[S.score_team_1];
    this.state[S.score_team_2] = last[S.score_team_2];
    this.before = this.state.slice();
  }

  /** Throws the ball into the middle. The seed drawn here is the only randomness in the game. */
  toss(): void {
    tossBall(this.state, crypto.getRandomValues(new Int32Array(1))[0]);
    this.before.set(this.state);
  }

  /** Runs every tick that is due and returns how far time is into the next one, 0 to 1. */
  advance(now: number): number {
    if (!this.running) return 1;
    if (now - this.clock > MAX_CATCH_UP_MS) this.clock = now - TICK_MS;
    while (this.clock + TICK_MS <= now) {
      this.clock += TICK_MS;
      this.tick();
    }
    return (now - this.clock) / TICK_MS;
  }

  private tick(): void {
    for (const event of this.queue.take(this.clock)) this.controls.handle(event);
    this.input.fill(0);
    this.controls.sample(
      {
        team: team_1,
        mmPerCount: mmPerCount(this.settings.mouseSensitivity),
        state: this.state,
      },
      this.input,
    );
    this.before.set(this.state);
    step(this.state, this.input);
    // The pause after a goal, or after the ball left play, is over.
    if (this.before[S.goalTimer] > 0 && this.state[S.goalTimer] === 0) this.toss();
  }
}
