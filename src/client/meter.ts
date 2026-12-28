/** How often the numbers change, in ms. Any faster and they could not be read. */
const EVERY_MS = 500;

/** Frames per second and ping in the corner. Hidden until the player asks for them. */
export class Meter {
  private frames = 0;
  private since = 0;

  constructor(private readonly element: HTMLElement) {}

  get shown(): boolean {
    return !this.element.hidden;
  }

  toggle(): void {
    this.element.hidden = this.shown;
    this.element.textContent = 'FPS ...';
    this.frames = 0;
    this.since = performance.now();
  }

  /** Counts a frame. The ping is null outside of a room, and before its first answer. */
  frame(now: number, ping: number | null): void {
    if (!this.shown) return;
    this.frames++;
    const passed = now - this.since;
    if (passed < EVERY_MS) return;
    const fps = `FPS ${Math.round((this.frames * 1000) / passed)}`;
    this.element.textContent = ping === null ? fps : `${fps}   ping ${ping} ms`;
    this.frames = 0;
    this.since = now;
  }
}
