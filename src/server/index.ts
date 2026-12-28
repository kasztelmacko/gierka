import { defineRoom, defineServer } from 'colyseus';
import { ROOM_NAME } from '../net/state.ts';
import { TableRoom } from './room.ts';

/** Vite runs this next to the page, and builds it as a program of its own for a real server. */
export const server = defineServer({
  rooms: { [ROOM_NAME]: defineRoom(TableRoom) },
  greet: false,
});
