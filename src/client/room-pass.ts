import type { Room } from '@colyseus/sdk';

/** The pass back into the room after the page was loaded again. */
const PASS_KEY = 'room-pass';

export const savePass = ({ roomId, reconnectionToken }: Room) =>
  sessionStorage.setItem(PASS_KEY, JSON.stringify([roomId, reconnectionToken]));

export function readPass(code: string): string | null {
  const [room, pass] = JSON.parse(sessionStorage.getItem(PASS_KEY) ?? '[]') as string[];
  return room === code ? pass : null;
}

export const forgetPass = () => sessionStorage.removeItem(PASS_KEY);
