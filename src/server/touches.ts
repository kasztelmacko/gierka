import {
  attackSign, FIELD_HALF_X, GOAL_HALF_Y, ROD_COUNT, RODS, S, type SimState, type Team, team_1, team_2, TICK_RATE, toMm,
} from '../core/index.ts';

const KMH = (TICK_RATE / 1000) * 3.6;

/** How fast the ball is, in km/h. */
const speedOf = (state: SimState): number =>
  toMm(Math.hypot(state[S.ballVX], state[S.ballVY], state[S.ballVZ])) * KMH;

/** A ball slower than this only rolls to the goal, in km/h. */
const SHOT_KMH = 5;
/** A ball that goes in this soon after a touch, off a wall for example, was not saved. */
const SAVED_TICKS = TICK_RATE;

/** The team whose goal the ball flies into if nothing stops it, or null. */
function threatened(state: SimState): Team | null {
  const [vx, vy] = [state[S.ballVX], state[S.ballVY]];
  if (vx === 0 || speedOf(state) < SHOT_KMH) return null;
  const way = FIELD_HALF_X - toMm(state[S.ballX]) * Math.sign(vx);
  const y = toMm(state[S.ballY]) + (vy / Math.abs(vx)) * way;
  if (Math.abs(y) >= GOAL_HALF_Y) return null;
  return attackSign(team_1) * vx < 0 ? team_1 : team_2;
}

/** Counts for each row how long it had the ball, how fast its best shot was and what it saved, in the whole match. */
export class Touches {
  /** The ball belongs to the row that touched it last, in steps. */
  readonly time = new Float64Array(ROD_COUNT);
  /** In km/h. */
  readonly best = new Float64Array(ROD_COUNT);
  /** Shots of the other team that were going in until this row touched them. */
  readonly saves = new Uint16Array(ROD_COUNT);
  private rod: number | null = null;
  /** The team whose shot it is. A touch that does not keep the ball out leaves it theirs. */
  private shooter: Team | null = null;
  /** The team whose goal was in danger in the step before, and whether the row that touches the ball now has to save it. */
  private danger: Team | null = null;
  private saving = false;
  /** The row that kept the ball out a moment ago, and since when. */
  private saved: { readonly rod: number; readonly tick: number } | null = null;
  private goals = 0;
  /** How fast the ball came to the row that touches it now, or null while none does. */
  private came: number | null = null;
  private speed = 0;

  /** Looks at the state after a step, in which these rows touched the ball: one bit each. */
  follow(state: SimState, touched: number): void {
    const goals = state[S.score_team_1] + state[S.score_team_2];
    if (goals !== this.goals) this.saved = null;
    this.goals = goals;
    // Nobody plays during a countdown.
    if (state[S.goalTimer] > 0) {
      this.confirm();
      this.forget();
      return;
    }
    if (this.saved && state[S.tick] - this.saved.tick >= SAVED_TICKS) this.confirm();
    const speed = speedOf(state);
    if (touched !== 0) {
      // While several rows press on the ball, it stays with the one that had it.
      if (this.rod === null || (touched & (1 << this.rod)) === 0) {
        if (this.came !== null) this.release(state);
        this.rod = 31 - Math.clz32(touched);
        this.came = null;
      }
      if (this.came === null) {
        const { team } = RODS[this.rod];
        // The other team has the ball again, so the next shot is a new one.
        if (this.saved && RODS[this.saved.rod].team !== team) this.confirm();
        this.came = this.speed;
        this.saving = this.danger === team && this.shooter !== null && this.shooter !== team;
      }
    } else if (this.came !== null) {
      // A ball that only bounces off gets slower, and is no shot.
      if (speed > this.came) this.best[this.rod!] = Math.max(this.best[this.rod!], speed);
      this.release(state);
      this.came = null;
    }
    if (this.rod !== null) this.time[this.rod]++;
    this.speed = speed;
    this.danger = threatened(state);
  }

  /** The ball leaves the row that touched it. */
  private release(state: SimState): void {
    const { team } = RODS[this.rod!];
    if (this.saving) {
      this.saving = false;
      if (threatened(state) === team) return;
      this.saved = { rod: this.rod!, tick: state[S.tick] };
    }
    this.shooter = team;
  }

  private confirm(): void {
    if (this.saved) this.saves[this.saved.rod]++;
    this.saved = null;
  }

  /** There is a new ball, which nobody has touched. */
  forget(): void {
    this.rod = this.came = this.shooter = this.danger = null;
    this.saving = false;
    this.saved = null;
    this.speed = 0;
  }
}
