import { TEAM_RODS, type Team, team_1, team_2 } from '../core/index.ts';

export interface Seat {
  readonly team: Team;
  /** The rows it plays: 0 goalkeeper, 1 defence, 2 midfield, 3 attack. */
  readonly slots: readonly number[];
}

/** How many play in team 1 and in team 2. */
export type Sizes = readonly [number, number];

const ALL = [0, 1, 2, 3];
const BACK = [0, 1];
const FRONT = [2, 3];

/** All rows of a team, for whoever plays alone. */
export const WHOLE: readonly [Seat, Seat] = [
  { team: team_1, slots: ALL },
  { team: team_2, slots: ALL },
];
const PAIRS: readonly Seat[] = [
  { team: team_1, slots: BACK },
  { team: team_1, slots: FRONT },
  { team: team_2, slots: BACK },
  { team: team_2, slots: FRONT },
];

/** Every team has two places in the lobby: 0 and 1 for team 1, 2 and 3 for team 2. */
export const PLACES = [0, 1, 2, 3];

export const teamAt = (place: number): Team => (place < 2 ? team_1 : team_2);

/** The other place of the same team. */
export const otherPlace = (place: number): number => (place % 2 === 0 ? place + 1 : place - 1);

/** What the player at a place plays: all rows alone, two rows with a teammate. Null for -1, a watcher. */
export function seatAt(place: number, sizes: Sizes): Seat | null {
  if (!PLACES.includes(place)) return null;
  const team = teamAt(place);
  return sizes[team] === 2 ? PAIRS[place] : WHOLE[team];
}

/**
 * The rows of a team that the lobby shows in its colour to someone at that place. Whoever shares a
 * team sees only their own two in colour, and everyone else those of all who play.
 */
export function coloredRows(team: Team, place: number, sizes: Sizes): readonly number[] {
  const seat = seatAt(place, sizes);
  if (seat && sizes[seat.team] === 2) return team === seat.team ? seat.slots : [];
  return sizes[team] > 0 ? ALL : [];
}

/** Whether a player at that place moves this row of the table. */
export function plays(place: number, sizes: Sizes, rod: number): boolean {
  const seat = seatAt(place, sizes);
  return seat !== null && seat.slots.some((slot) => TEAM_RODS[seat.team][slot] === rod);
}

/** Whether a match with these teams needs someone at the place. Whoever plays alone has the first one. */
export const inPlay = (place: number, sizes: Sizes): boolean => place % 2 < sizes[teamAt(place)];

export const NAME_LENGTH = 12;
