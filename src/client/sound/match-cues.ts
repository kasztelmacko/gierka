import type { Team } from '../../core/index.ts';
import type { CountdownBeat } from './effect-waves.ts';

// Tell when an effect is heard, from what each frame shows of the match.

export class GoalCue {
  private last: readonly number[] | null = null;

  /** To be called for each frame with the goals of both teams, or null outside of a match. Gives the team that scored. */
  follow(score: readonly [number, number] | null): Team | null {
    const { last } = this;
    this.last = score;
    if (!score || !last) return null;
    const scorer = score.findIndex((goals, team) => goals > last[team]);
    return scorer === -1 ? null : (scorer as Team);
  }
}

export class CountdownCue {
  private last = 0;

  /** To be called for each frame with the number that is shown, 0 for none, or null outside of a match. */
  follow(number: number | null): CountdownBeat | null {
    const { last } = this;
    // A correction by the server can show a number again for a moment, which is not heard twice.
    if (number !== null && number > last && last > 0) return null;
    this.last = number ?? 0;
    if (number === null || number === last) return null;
    return number > 0 ? 'number' : last === 1 ? 'start' : null;
  }
}
