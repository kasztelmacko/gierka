/** Raw input with the time it happened, on the performance.now() clock. */
export type InputEvent =
  | { readonly t: number; readonly type: 'key'; readonly code: string; readonly down: boolean }
  | { readonly t: number; readonly type: 'move'; readonly dx: number; readonly dy: number };

/** A longer silence means the mouse stood still, not that it reports this slowly. */
const MAX_INTERVAL_MS = 20;
/**
 * A slow hand moves the mouse by single counts with pauses in between. Played back one by
 * one they would jerk the foot, which would knock the ball away instead of pushing it. The
 * foot therefore follows the hand from about this many counts behind, a millimetre or so,
 * at the average speed of the last few counts.
 */
const FOLLOW_COUNTS = 6;
/** The foot catches up with a hand that stopped within a few times this long. */
const MAX_FOLLOW_MS = 60;

interface Queued {
  event: InputEvent;
  /** When a movement has been handed over completely. */
  end: number;
}

/**
 * Collects input with timestamps so that each event lands in the tick it belongs
 * to. Browsers deliver mouse moves once per display frame, but every sample in
 * between comes along as a coalesced event with its own time. Reading those makes
 * a flick the same at 60 and 240 Hz displays, and through a slow frame.
 *
 * A mouse sample is the distance covered since the one before it. Handing it over
 * all at once would make the foot stop and jump, at twice the hand's speed with a
 * 125 Hz mouse, and the ball would leave at the speed of the jump. Each sample is
 * therefore played back over the time it was measured in, which starts it at most
 * one sample interval late and changes neither its distance nor its speed. A slow
 * hand is followed evenly on top of that, see FOLLOW_COUNTS.
 */
export class InputQueue {
  private events: Queued[] = [];
  private lastTime = 0;
  private lastMove = -Infinity;
  /** The mouse's own reporting time, from the closest recent samples. */
  private period = 8;
  /** Recent time per count, in ms. */
  private pace = MAX_FOLLOW_MS;
  /** Movement the foot has yet to follow, in counts. */
  private restX = 0;
  private restY = 0;
  private takenUntil = -Infinity;

  add(event: InputEvent): void {
    // Keeps delivery order even if a browser reports a slightly older time.
    const t = (this.lastTime = Math.max(this.lastTime, event.t));
    let end = t;
    if (event.type === 'move') {
      const since = t - this.lastMove;
      const steady = since > 0 && since <= MAX_INTERVAL_MS;
      if (steady) this.period = Math.min(since, this.period * 1.05);
      this.lastMove = t;
      end = t + (steady ? since : this.period);
      this.measurePace(Math.max(Math.abs(event.dx), Math.abs(event.dy)), since);
    }
    this.events.push({ event: { ...event, t }, end });
  }

  private measurePace(counts: number, since: number): void {
    if (counts === 0) return;
    // A big first step after a rest is the start of a quick movement.
    const time = since > MAX_INTERVAL_MS && counts >= FOLLOW_COUNTS ? this.period : since;
    const pace = Math.min(time / counts, MAX_FOLLOW_MS);
    // Averaged, because single counts come unevenly, but afresh after a rest, and quick to
    // follow a hand that speeds up.
    if (since > MAX_INTERVAL_MS) this.pace = pace;
    else this.pace = Math.min(this.pace + (pace - this.pace) * 0.125, 2 * pace);
  }

  /** Lets the foot follow the hand. Movement of many counts per report is smooth and passes at once. */
  private follow(dx: number, dy: number, time: number): { dx: number; dy: number } {
    this.restX += dx;
    this.restY += dy;
    const behind = Math.max(0, FOLLOW_COUNTS - this.period / this.pace);
    const delay = Math.min(behind * this.pace, MAX_FOLLOW_MS);
    const left = Math.hypot(this.restX, this.restY);
    const share = delay > 0 && left > 0.02 ? 1 - Math.exp(-time / delay) : 1;
    const out = { dx: this.restX * share, dy: this.restY * share };
    this.restX -= out.dx;
    this.restY -= out.dy;
    return out;
  }

  addMove(event: PointerEvent): void {
    const samples = event.getCoalescedEvents?.() ?? [];
    let restX = event.movementX;
    let restY = event.movementY;
    for (const sample of samples) {
      restX -= sample.movementX;
      restY -= sample.movementY;
      this.add({ t: sample.timeStamp, type: 'move', dx: sample.movementX, dy: sample.movementY });
    }
    // Covers browsers whose samples carry no movement of their own.
    if (restX !== 0 || restY !== 0) {
      this.add({ t: event.timeStamp, type: 'move', dx: restX, dy: restY });
    }
  }

  /** Removes and returns the events up to the given time, splitting a movement that goes on after it. */
  take(until: number): InputEvent[] {
    const out: InputEvent[] = [];
    let rest: Queued[] = [];
    let dx = 0;
    let dy = 0;
    const move = (t: number) => {
      const followed = this.follow(dx, dy, Math.max(0, t - this.takenUntil));
      this.takenUntil = Math.max(this.takenUntil, t);
      dx = dy = 0;
      if (followed.dx !== 0 || followed.dy !== 0) out.push({ t, type: 'move', ...followed });
    };
    let n = 0;
    for (; n < this.events.length && this.events[n].event.t <= until; n++) {
      const { event, end } = this.events[n];
      if (event.type === 'key') {
        // Movement from before a key belongs to the rods that were picked then. Only what the
        // foot is still behind a slow hand goes on after it. All at once it would kick the ball.
        for (const { event: earlier } of rest) {
          if (earlier.type !== 'move') continue;
          dx += earlier.dx;
          dy += earlier.dy;
        }
        rest = [];
        move(event.t);
        out.push(event);
        continue;
      }
      const share = end <= until ? 1 : (until - event.t) / (end - event.t);
      dx += event.dx * share;
      dy += event.dy * share;
      if (share < 1) {
        rest.push({ event: { ...event, t: until, dx: event.dx * (1 - share), dy: event.dy * (1 - share) }, end });
      }
    }
    this.events = [...rest, ...this.events.slice(n)];
    move(until);
    return out;
  }

  clear(): void {
    this.events = [];
    this.restX = this.restY = 0;
  }
}
