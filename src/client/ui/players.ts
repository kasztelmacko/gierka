import { type Member, type RoomState, sizesOf } from '../../net/state.ts';
import { teamAt } from '../../net/seats.ts';

/** What the two places of a team are called: rows 1 and 2, and rows 3 and 4. */
export const POSITIONS = ['goalie', 'attacker'];

export const nameOf = ({ name, here }: Member) => (here ? name : `${name} (away)`);

/** What someone at that place plays. Whoever is alone in a team has all of its rows. */
export const positionOf = (place: number, state: RoomState) =>
  sizesOf(state)[teamAt(place)] === 2 ? POSITIONS[place % 2] : 'all rows';
