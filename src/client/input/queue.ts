/** Raw input with the time it happened, on the performance.now() clock. */
export type InputEvent =
  | { readonly t: number; readonly type: 'key'; readonly code: string; readonly down: boolean }
  | {
      readonly t: number;
      readonly type: 'move';
      readonly dx: number;
      readonly dy: number;
      /** Speed of the hand in counts per ms, set by the queue. */
      readonly speed?: number;
    };

/** A longer silence means the mouse stood still, not that it reports this slowly. */
const MAX_INTERVAL_MS = 20;
/**
 * A slow hand moves the mouse by single counts with pauses in between. The foot would jerk
 * by one count at a time and knock the ball away instead of pushing it. So a movement is
 * spread over at least the time the hand needs for this many counts. The foot then stays
 * about half of them behind the hand, a fraction of a millimetre, and fast moves are not
 * affected.
 */
const SMOOTH_COUNTS = 4;
/**
 * The speed of the hand falls over about this long, as single samples are uneven. It rises
 * at once, or the start of a flick would count as slow and get the reach of a slow hand.
 */
const SPEED_MS = 6;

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
 * therefore played back over the time it was measured in, or longer when it is only a
 * count or so. That changes neither its distance nor the speed of a steady hand.
 */
export class InputQueue {
  private events: Queued[] = [];
  private lastTime = 0;
  private lastMove = -Infinity;
  /** The mouse's own reporting time, from the closest recent samples. */
  private period = 8;
  /** Recent time per count, in ms. */
  private pace = MAX_INTERVAL_MS;
  /** Recent speed of the hand, in counts per ms. */
  private speed = 0;

  add(event: InputEvent): void {
    // Keeps delivery order even if a browser reports a slightly older time.
    const t = (this.lastTime = Math.max(this.lastTime, event.t));
    let end = t;
    if (event.type === 'move') {
      const since = t - this.lastMove;
      const steady = since > 0 && since <= MAX_INTERVAL_MS;
      if (steady) this.period = Math.min(since, this.period * 1.05);
      this.lastMove = t;
      const own = steady ? since : this.period;
      end = t + Math.max(own, this.smoothing(event, since));
      const speed = Math.hypot(event.dx, event.dy) / own;
      const fallen = this.speed + (speed - this.speed) * (1 - Math.exp(-since / SPEED_MS));
      this.speed = Math.max(speed, fallen);
      this.events.push({ event: { ...event, t, speed: this.speed }, end });
      return;
    }
    this.events.push({ event: { ...event, t }, end });
  }

  /** How long a movement of few counts is spread, in whole reporting times so that samples overlap evenly. */
  private smoothing({ dx, dy }: { dx: number; dy: number }, since: number): number {
    const counts = Math.max(Math.abs(dx), Math.abs(dy));
    if (counts === 0) return 0;
    const pace = Math.min(since, MAX_INTERVAL_MS) / counts;
    // Averaged, because single counts come unevenly, but quick to follow a hand that speeds up.
    this.pace = Math.min(this.pace + (pace - this.pace) / 4, 2 * pace);
    if (counts >= SMOOTH_COUNTS) return 0;
    const reports = Math.ceil(Math.min(SMOOTH_COUNTS * this.pace, MAX_INTERVAL_MS) / this.period - 0.01);
    return reports > 1 ? reports * this.period : 0;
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
    let n = 0;
    for (; n < this.events.length && this.events[n].event.t <= until; n++) {
      const { event, end } = this.events[n];
      if (event.type === 'key') {
        // Movement from before a key belongs to the rods that were picked then.
        for (const earlier of rest) out.push(earlier.event);
        rest = [];
        out.push(event);
      } else if (end <= until) {
        out.push(event);
      } else {
        const share = (until - event.t) / (end - event.t);
        const dx = event.dx * share;
        const dy = event.dy * share;
        if (share > 0) out.push({ ...event, dx, dy });
        rest.push({ event: { ...event, t: until, dx: event.dx - dx, dy: event.dy - dy }, end });
      }
    }
    this.events = [...rest, ...this.events.slice(n)];
    return out;
  }

  clear(): void {
    this.events = [];
  }
}
