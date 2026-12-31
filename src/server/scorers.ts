import { CONFIG } from '../config.ts';
import { attackSign, RODS, S, type SimState, type Team, team_1, team_2, TICK_RATE } from '../core/index.ts';

/** A shot that goes in this soon after the other team got a foot to it was only deflected. */
const DEFLECTION_TICKS = CONFIG.stats.deflection * TICK_RATE;

/** A goal and the row it came from. An own goal counts for the other team. */
export interface Goal {
  readonly rod: number;
  readonly own: boolean;
}

/**
 * Finds out who scored, from the rows that touch the ball. The last one to do so scored the goal,
 * unless it only deflected a shot of the other team.
 */
export class Scorers {
  /** The last row of each team that touched the ball, or null. */
  private rows: [number | null, number | null] = [null, null];
  /** The team that touched it last, since when, and whether the ball was on its way to their goal then. */
  private team: Team | null = null;
  private since = 0;
  private shot = false;
  private speed = 0;
  private score: [number, number] = [0, 0];

  /** The ball was thrown in. */
  forget(): void {
    this.rows = [null, null];
    this.team = null;
  }

  /** Looks at the state after a step, in which these rows touched the ball: one bit each. */
  follow(state: SimState, touched: number): Goal | null {
    const before = this.score;
    this.score = [state[S.score_team_1], state[S.score_team_2]];
    this.touch(state[S.tick], touched);
    this.speed = state[S.ballVX];
    const scored = [team_1, team_2].find((team) => this.score[team] > before[team]);
    return scored === undefined ? null : this.goalFor(scored, state[S.tick]);
  }

  private touch(tick: number, touched: number): void {
    if (touched === 0) return;
    const teams = new Set<Team>();
    RODS.forEach(({ team }, rod) => {
      if ((touched & (1 << rod)) === 0) return;
      this.rows[team] = rod;
      teams.add(team);
    });
    // While both teams press on the ball, it stays with the one that had it.
    if (this.team !== null && teams.has(this.team)) return;
    const [team] = teams;
    this.team = team;
    this.since = tick;
    this.shot = this.speed * attackSign(team) < 0;
  }

  private goalFor(scored: Team, tick: number): Goal | null {
    if (this.team === null) return null;
    const shooter = this.rows[scored];
    const deflected = this.shot && tick - this.since <= DEFLECTION_TICKS;
    if (shooter !== null && (this.team === scored || deflected)) return { rod: shooter, own: false };
    return { rod: this.rows[this.team]!, own: true };
  }
}
