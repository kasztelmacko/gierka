import { schema, type SchemaType, t } from '@colyseus/schema';
import { inPlay, PLACES, type Sizes } from './seats.ts';

// What Colyseus keeps the same on the server and in every browser of a room.

export const ROOM_NAME = 'table';

export const Member = schema(
  {
    name: t.string(),
    /** Place in the lobby, see seats.ts, or -1 for someone who only watches. */
    seat: t.int8().default(-1),
    /** False while the connection is broken. The seat is kept for a while. */
    here: t.boolean().default(true),
    ready: t.boolean().default(false),
    /** Whether they asked their teammate to trade positions, who has not answered yet. */
    asks: t.boolean().default(false),
    /** What they did in this match. */
    goals: t.uint8().default(0),
    ownGoals: t.uint8().default(0),
    /** The next three are known once the match is won. The fastest ball they shot, in km/h. */
    bestShot: t.uint8().default(0),
    /** How much of the time they had the ball, in %. */
    ballTime: t.uint8().default(0),
    /** Shots that they kept out of their goal. */
    saves: t.uint8().default(0),
    /** Time to the server and back in ms, as their browser measures it, or 0 before that. */
    ping: t.uint16().default(0),
  },
  'Member',
);
export type Member = SchemaType<typeof Member>;

export const RoomState = schema(
  {
    /** How many play in each team. In a match this stays as it was at the start. */
    size1: t.uint8().default(0),
    size2: t.uint8().default(0),
    /** Colours and ball for everyone, as JSON of a TableLook. */
    look: t.string(),
    /** In the order they came. */
    members: t.map(Member),
    /** Who picks the look and starts and ends the match. The one who has been here longest. */
    host: t.string(),
    playing: t.boolean().default(false),
    /** The match stands still until every place is taken again. */
    waiting: t.boolean().default(false),
    /** The numbers of the match, see world.ts. */
    world: t.array('int32'),
  },
  'RoomState',
);
export type RoomState = SchemaType<typeof RoomState>;

export const sizesOf = ({ size1, size2 }: Pick<RoomState, 'size1' | 'size2'>): Sizes => [size1, size2];

export const seatedIn = ({ members }: RoomState): Member[] => [...members.values()].filter(({ seat }) => seat >= 0);

/** Whether the match is for one player, with nobody at the rows of the other team. */
export const isSolo = ({ size1, size2 }: Pick<RoomState, 'size1' | 'size2'>): boolean => size1 + size2 === 1;

/**
 * Someone plays, both teams have a player unless there is only one, and everyone who plays is
 * ready. Whoever is alone in the lobby has nobody to tell that.
 */
export const canStart = (state: RoomState): boolean =>
  (isSolo(state) || Math.min(...sizesOf(state)) > 0) &&
  (state.members.size === 1 || seatedIn(state).every(({ ready }) => ready));

/** The first place that a match needs and nobody is at, or null. */
export const freePlace = (state: RoomState): number | null =>
  PLACES.find(
    (place) => inPlay(place, sizesOf(state)) && !seatedIn(state).some(({ seat, here }) => seat === place && here),
  ) ?? null;
