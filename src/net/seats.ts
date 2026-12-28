import { type Team, team_1, team_2 } from '../core/index.ts';

export type Mode = '1v1' | '2v2';

export interface Seat {
  readonly team: Team;
  /** The rows it plays: 0 goalkeeper, 1 defence, 2 midfield, 3 attack. */
  readonly slots: readonly number[];
}

const ALL = [0, 1, 2, 3];
const BACK = [0, 1];
const FRONT = [2, 3];

export const SEATS: Record<Mode, readonly Seat[]> = {
  '1v1': [
    { team: team_1, slots: ALL },
    { team: team_2, slots: ALL },
  ],
  '2v2': [
    { team: team_1, slots: BACK },
    { team: team_1, slots: FRONT },
    { team: team_2, slots: BACK },
    { team: team_2, slots: FRONT },
  ],
};

export const NAME_LENGTH = 12;
