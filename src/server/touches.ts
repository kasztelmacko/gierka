import { ROD_COUNT, S, type SimState } from '../core/index.ts';
import { Saves } from './saves.ts';
import { speedOf } from './speed.ts';

/** Counts for each row how long it had the ball, how fast its best shot was and what it saved, in the whole match. */
export class Touches {
  /** In steps. The ball belongs to the row that touched it last. */
  readonly time = new Float64Array(ROD_COUNT);
  /** In km/h. */
  readonly best = new Float64Array(ROD_COUNT);
  readonly saves = new Saves();
  /** The row that has the ball. */
  private rod: number | null = null;
  /** How fast the ball came to the row that touches it now, or null while none does. */
  private came: number | null = null;
  /** How fast the ball was in the step before. */
  private speed = 0;
  private goals = 0;

  /** Looks at the state after a step, in which these rows touched the ball: one bit each. */
  follow(state: SimState, touched: number): void {
    const goals = state[S.score_team_1] + state[S.score_team_2];
    const scored = goals !== this.goals;
    this.goals = goals;
    // Nobody plays during a countdown.
    if (state[S.goalTimer] > 0) {
      this.saves.stop(scored);
      this.forget();
      return;
    }
    const speed = speedOf(state);
    if (touched !== 0) this.touch(state, touched);
    else if (this.came !== null) {
      // A ball that only bounces off gets slower, and is no shot.
      if (speed > this.came) this.best[this.rod!] = Math.max(this.best[this.rod!], speed);
      this.release(state);
    }
    if (this.rod !== null) this.time[this.rod]++;
    this.speed = speed;
    this.saves.follow(state);
  }

  private touch(state: SimState, touched: number): void {
    // While several rows press on the ball, it stays with the one that had it.
    if (this.rod === null || (touched & (1 << this.rod)) === 0) {
      if (this.came !== null) this.release(state);
      this.rod = 31 - Math.clz32(touched);
    }
    if (this.came !== null) return;
    this.came = this.speed;
    this.saves.touch(this.rod);
  }

  /** The ball leaves the row that touched it. */
  private release(state: SimState): void {
    this.saves.release(this.rod!, state);
    this.came = null;
  }

  /** There is a new ball, which nobody has touched. */
  forget(): void {
    this.rod = this.came = null;
    this.speed = 0;
    this.saves.forget();
  }
}
