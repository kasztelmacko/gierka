/** Raw input with the time it happened, on the performance.now() clock. */
export type InputEvent =
  | { readonly t: number; readonly type: 'key'; readonly code: string; readonly down: boolean }
  | { readonly t: number; readonly type: 'button'; readonly button: number; readonly down: boolean }
  | { readonly t: number; readonly type: 'move'; readonly dx: number };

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
    let rest = event.movementX;
    for (const sample of samples) {
      rest -= sample.movementX;
      this.add({ t: sample.timeStamp, type: 'move', dx: sample.movementX });
    }
    // Covers browsers whose samples carry no movement of their own.
    if (rest !== 0) this.add({ t: event.timeStamp, type: 'move', dx: rest });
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
