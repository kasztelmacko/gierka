/** Raw input with the time it happened, on the performance.now() clock. */
export type InputEvent =
  | { readonly t: number; readonly type: 'key'; readonly code: string; readonly down: boolean }
  | { readonly t: number; readonly type: 'move'; readonly dx: number; readonly dy: number };

/**
 * Collects input with timestamps so that each event lands in the tick it belongs
 * to. Browsers deliver mouse moves once per display frame, but every sample in
 * between comes along as a coalesced event with its own time. Reading those makes
 * a flick the same at 60 and 240 Hz displays, and through a slow frame.
 */
export class InputQueue {
  private events: InputEvent[] = [];
  private lastTime = 0;

  add(event: InputEvent): void {
    // Keeps delivery order even if a browser reports a slightly older time.
    this.lastTime = Math.max(this.lastTime, event.t);
    this.events.push({ ...event, t: this.lastTime });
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

  /** Removes and returns the events up to the given time. */
  take(until: number): InputEvent[] {
    let n = 0;
    while (n < this.events.length && this.events[n].t <= until) n++;
    return this.events.splice(0, n);
  }

  clear(): void {
    this.events = [];
  }
}
