import { CONFIG } from '../config.ts';
import {
  attackSign, FIELD_HALF_X, GOAL_HALF_Y, ROD_COUNT, RODS, S, type SimState, type Team, team_1, team_2, TICK_RATE, toMm,
} from '../core/index.ts';
import { speedOf } from './speed.ts';

/** A ball slower than this only rolls to the goal, in km/h. */
const SHOT_KMH = CONFIG.stats.slowestShot;
/** A ball that goes in this soon after a touch, off a wall for example, was not saved. */
const SAVED_TICKS = CONFIG.stats.savedAfter * TICK_RATE;

/** The team whose goal the ball flies into if nothing stops it, or null. */
function threatened(state: SimState): Team | null {
  const [vx, vy] = [state[S.ballVX], state[S.ballVY]];
  if (vx === 0 || speedOf(state) < SHOT_KMH) return null;
  const way = FIELD_HALF_X - toMm(state[S.ballX]) * Math.sign(vx);
  const y = toMm(state[S.ballY]) + (vy / Math.abs(vx)) * way;
  if (Math.abs(y) >= GOAL_HALF_Y) return null;
  return attackSign(team_1) * vx < 0 ? team_1 : team_2;
}

/** Counts the shots of the other team that were going in until a row touched them, for each row. */
export class Saves {
  readonly count = new Uint16Array(ROD_COUNT);
  /** The team whose shot it is. A touch that does not keep the ball out leaves it theirs. */
  private shooter: Team | null = null;
  /** The team whose goal was in danger in the step before. */
  private danger: Team | null = null;
  /** Whether the row that touches the ball now has to save it. */
  private saving = false;
  /** The row that kept the ball out a moment ago, and since when. It counts once the ball stays out. */
  private pending: { readonly rod: number; readonly tick: number } | null = null;

  /** The ball reaches this row. */
  touch(rod: number): void {
    const { team } = RODS[rod];
    // The other team has the ball again, so the next shot is a new one.
    if (this.pending && RODS[this.pending.rod].team !== team) this.confirm();
    this.saving = this.danger === team && this.shooter !== null && this.shooter !== team;
  }

  /** The ball leaves this row. */
  release(rod: number, state: SimState): void {
    const { team } = RODS[rod];
    const missed = this.saving && threatened(state) === team;
    if (this.saving && !missed) this.pending = { rod, tick: state[S.tick] };
    if (!missed) this.shooter = team;
    this.saving = false;
  }

  /** Looks at the ball after each step in which it is in play. */
  follow(state: SimState): void {
    if (this.pending && state[S.tick] - this.pending.tick >= SAVED_TICKS) this.confirm();
    this.danger = threatened(state);
  }

  /** Play stops, with a goal or without one. */
  stop(goal: boolean): void {
    if (!goal) this.confirm();
    this.forget();
  }

  private confirm(): void {
    if (this.pending) this.count[this.pending.rod]++;
    this.pending = null;
  }

  /** There is a new ball, which nobody has touched. */
  forget(): void {
    this.shooter = this.danger = this.pending = null;
    this.saving = false;
  }
}
