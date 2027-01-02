import { GOAL_PAUSE_TICKS, ROWS_STAY_TICKS, S, type Team } from '../../core/index.ts';
import { CONFIG } from '../../config.ts';
import { ballAfterFoul, isTimeUp, isWon } from '../../net/world.ts';
import { verdict } from '../field/verdict.ts';
import { CountdownCue, GoalCue } from '../sound/match-cues.ts';
import type { Speaker } from '../sound/speaker.ts';
import { toast } from '../ui/toast.ts';
import { countAt, type Countdown } from './countdown.ts';

/** The note about a foul stays until the ball is back. */
const FOUL_NOTE_MS = 3000;

/** Tells the player what happens in a match, with sounds, notes and the big text over the table. */
export class Announcer {
  private readonly goalCue = new GoalCue();
  private readonly countdownCue = new CountdownCue();
  /** Goals plus the pause of the last frame, to notice a ball that left play without a goal. */
  private lastGoals = 0;
  private wasPaused = false;
  /** Whether the ball left play without a goal, a foul or a row that took too long. */
  private out = false;

  constructor(private readonly speaker: Speaker, private readonly countdown: Countdown) {}

  /** A match starts. */
  begin(): void {
    this.lastGoals = 0;
    // The countdown at the start is not one after a goal.
    this.wasPaused = true;
    this.out = false;
  }

  /** The effects are heard in the menus too. The match is that of the server, or null outside of one. */
  playEffects(match: ArrayLike<number> | null, ticksLeft: number): void {
    // The server decides about a goal, so that none is heard that did not count.
    const scorer = this.goalCue.follow(match && [match[S.score_team_1], match[S.score_team_2]]);
    if (scorer !== null) this.speaker.goal(scorer);
    // After the last goal there is no countdown.
    const beat = this.countdownCue.follow(match && !isWon(match) ? countAt(ticksLeft) : null);
    if (beat) this.speaker.countdown(beat);
  }

  /** Notices why the ball is out of play without a goal, and explains the rules in a note. */
  noticeOut(match: ArrayLike<number>): void {
    const goals = match[S.score_team_1] + match[S.score_team_2];
    const paused = match[S.goalTimer] > 0;
    if (!paused) this.out = false;
    else if (!this.wasPaused) {
      const team = ballAfterFoul(match);
      if (team !== null) toast(`Full spin, no goal. Team ${team + 1} gets the ball`, false, FOUL_NOTE_MS);
      else if (isTimeUp(match)) toast(`${CONFIG.rowLimit.seconds} seconds at one row, new ball`);
      else this.out = goals === this.lastGoals;
    }
    this.lastGoals = goals;
    this.wasPaused = paused;
  }

  /** Shows the big text over the table. True in the moment when it tells this team, or someone who watches, of a win. */
  showText(match: ArrayLike<number> | null, ticksLeft: number, team: Team | null): boolean {
    const { countdown } = this;
    const why = match && (ballAfterFoul(match) !== null ? 'Foul' : isTimeUp(match) ? 'Too long' : this.out ? 'Out of play' : null);
    if (why && ticksLeft > 0 && countAt(ticksLeft) === 0) countdown.show(why);
    else if (!match || !isWon(match)) countdown.count(ticksLeft);
    else if (match[S.goalTimer] <= GOAL_PAUSE_TICKS - ROWS_STAY_TICKS) {
      const text = verdict(match, team);
      return countdown.show(text) && text !== 'Defeat';
    }
    return false;
  }

  hideText(): void {
    this.countdown.show('');
  }
}
