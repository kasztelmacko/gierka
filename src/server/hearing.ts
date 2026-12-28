import type { TickInput } from '../core/index.ts';
import { clearRows, type HandsInput, restRows, unpackStep } from '../net/hands.ts';
import type { Seat } from '../net/seats.ts';
import { NET_RATE } from '../net/world.ts';

/** So many messages stay in reserve, because they do not arrive evenly. */
const SPARE = 1;
/** So many ticks show how many are really needed. */
const LOOK_TICKS = NET_RATE / 2;
/** A row is let go when nothing has been heard of its player for this many ticks. */
const LET_GO_TICKS = NET_RATE / 4;

/** The messages of a player that are waiting for their tick. */
interface Waiting {
  next(): HandsInput | undefined;
  readonly size: number;
}

/**
 * Turns the messages of one player into the steps of each tick. The network brings them unevenly:
 * when one is late the hands stand still, and what they did then follows. No movement gets lost.
 */
export class Hearing {
  private silent = 0;
  private ticks = 0;
  /** The fewest messages that were left over since the last look. */
  private spare = Infinity;
  /** Messages that wait for no reason and only make the rows slow. Each tick takes one more until they are gone. */
  private extra = 0;

  listen(messages: Waiting, seat: Seat, steps: readonly TickInput[]): void {
    const message = messages.next();
    if (message) {
      this.silent = 0;
      for (const input of steps) clearRows(input, seat);
      this.add(message, seat, steps);
    } else {
      const last = ++this.silent > LET_GO_TICKS ? null : steps[steps.length - 1];
      for (const input of steps) restRows(input, seat, last);
    }

    if (this.extra > 0) {
      this.extra--;
      const next = messages.next();
      if (next) this.add(next, seat, steps);
    }
    this.spare = Math.min(this.spare, messages.size);
    if (++this.ticks < LOOK_TICKS) return;
    this.extra = Math.max(0, this.spare - SPARE);
    this.spare = Infinity;
    this.ticks = 0;
  }

  private add(message: HandsInput, seat: Seat, steps: readonly TickInput[]): void {
    steps.forEach((input, step) => unpackStep(message, step, seat, input));
  }
}
