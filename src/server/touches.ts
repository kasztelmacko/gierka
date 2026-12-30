import { ROD_COUNT, S, type SimState, TICK_RATE, toMm } from '../core/index.ts';

const KMH = (TICK_RATE / 1000) * 3.6;

/** How fast the ball is, in km/h. */
const speedOf = (state: SimState): number =>
  toMm(Math.hypot(state[S.ballVX], state[S.ballVY], state[S.ballVZ])) * KMH;

/** Counts for each row how long it had the ball and how fast its best shot was, in the whole match. */
export class Touches {
  /** The ball belongs to the row that touched it last, in steps. */
  readonly time = new Float64Array(ROD_COUNT);
  /** In km/h. */
  readonly best = new Float64Array(ROD_COUNT);
  private rod: number | null = null;
  /** How fast the ball came to the row that touches it now, or null while none does. */
  private came: number | null = null;
  private speed = 0;

  /** Looks at the state after a step, in which these rows touched the ball: one bit each. */
  follow(state: SimState, touched: number): void {
    // Nobody plays during a countdown.
    if (state[S.goalTimer] > 0) {
      this.forget();
      return;
    }
    const speed = speedOf(state);
    if (touched !== 0) {
      // While several rows press on the ball, it stays with the one that had it.
      if (this.rod === null || (touched & (1 << this.rod)) === 0) {
        this.rod = 31 - Math.clz32(touched);
        this.came = null;
      }
      this.came ??= this.speed;
    } else if (this.came !== null) {
      // A ball that only bounces off gets slower, and is no shot.
      if (speed > this.came) this.best[this.rod!] = Math.max(this.best[this.rod!], speed);
      this.came = null;
    }
    if (this.rod !== null) this.time[this.rod]++;
    this.speed = speed;
  }

  /** There is a new ball, which nobody has touched. */
  forget(): void {
    this.rod = this.came = null;
    this.speed = 0;
  }
}
