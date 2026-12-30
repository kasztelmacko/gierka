import { S, type Team, team_1, team_2 } from '../../core/index.ts';
import { teamAt } from '../../net/seats.ts';

// How a match ended, going by its numbers.

export const winnerOf = (numbers: ArrayLike<number>): Team =>
  numbers[S.score_team_1] > numbers[S.score_team_2] ? team_1 : team_2;

/** The big word for a player of that team, or for someone who watches. */
export function verdict(numbers: ArrayLike<number>, team: Team | null): string {
  if (team === null) return 'Game over';
  return team === winnerOf(numbers) ? 'Victory' : 'Defeat';
}

interface Scored {
  readonly seat: number;
  readonly goals: number;
  readonly ownGoals: number;
}

/** The player with the most goals after taking off their own goals, and of equal ones a winner. */
export function bestOf<Player extends Scored>(players: readonly Player[], winner: Team): Player | undefined {
  const worth = ({ seat, goals, ownGoals }: Player) => goals - ownGoals + (teamAt(seat) === winner ? 0.5 : 0);
  return [...players].sort((a, b) => worth(b) - worth(a))[0];
}
