import { schema, type SchemaType, t } from '@colyseus/schema';
import type { Mode } from './seats.ts';

// What Colyseus keeps the same on the server and in every browser of a room.

export const ROOM_NAME = 'table';

export const Member = schema(
  {
    name: t.string(),
    /** Index into the seats of the mode, or -1 for someone who only watches. */
    seat: t.int8().default(-1),
    /** False while the connection is broken. The seat is kept for a while. */
    here: t.boolean().default(true),
  },
  'Member',
);
export type Member = SchemaType<typeof Member>;

export const RoomState = schema(
  {
    mode: t.string<Mode>().default('1v1'),
    /** In the order they came. */
    members: t.map(Member),
    /** Who picks the mode and starts and ends the match. The one who has been here longest. */
    host: t.string(),
    playing: t.boolean().default(false),
    /** The match stands still until every seat is taken again. */
    waiting: t.boolean().default(false),
    /** The numbers of the match, see world.ts. */
    world: t.array('int32'),
  },
  'RoomState',
);
export type RoomState = SchemaType<typeof RoomState>;
