export interface Vec2 {
  x: number;
  y: number;
}

/** Metres in one inch, so the velocity can be shown in m/s. */
export const METRES_PER_INCH = 0.0254;

const DT_MIN = 1 / 8000;
const DT_MAX = 0.05;
const EMA = 0.28;
const IDLE_MS = 80;

/**
 * Turns a mouse delta into a velocity. Dividing by DPI makes the same hand
 * movement give the same speed on a low-DPI and a high-DPI mouse.
 */
export function mouseVelocityVector(
  deltaPx: Vec2,
  dpi: number,
  dtSeconds: number,
  scaleUnitsPerInch = 1,
): Vec2 {
  if (dpi <= 0 || dtSeconds <= 0) {
    return { x: 0, y: 0 };
  }

  const inchesPerSecX = deltaPx.x / dpi / dtSeconds;
  const inchesPerSecY = deltaPx.y / dpi / dtSeconds;

  return {
    x: inchesPerSecX * scaleUnitsPerInch,
    y: inchesPerSecY * scaleUnitsPerInch,
  };
}

/** Smooths noisy per-event velocities from high polling rates. */
export class MouseVelocity {
  private lastT = 0;
  private pending: Vec2 = { x: 0, y: 0 };
  private smooth: Vec2 = { x: 0, y: 0 };

  reset(): void {
    this.lastT = 0;
    this.pending = { x: 0, y: 0 };
    this.smooth = { x: 0, y: 0 };
  }

  sample(deltaPx: Vec2, tMs: number, dpi: number, scaleUnitsPerInch = METRES_PER_INCH): Vec2 {
    if (this.lastT === 0) {
      this.lastT = tMs;
      this.pending = { x: deltaPx.x, y: deltaPx.y };
      return this.smooth;
    }

    const dt = (tMs - this.lastT) / 1000;
    this.pending = { x: this.pending.x + deltaPx.x, y: this.pending.y + deltaPx.y };
    if (dt < DT_MIN) return this.smooth;

    const used = Math.min(DT_MAX, dt);
    const raw = mouseVelocityVector(this.pending, dpi, used, scaleUnitsPerInch);
    this.pending = { x: 0, y: 0 };
    this.lastT = tMs;
    this.smooth = {
      x: this.smooth.x + EMA * (raw.x - this.smooth.x),
      y: this.smooth.y + EMA * (raw.y - this.smooth.y),
    };
    return this.smooth;
  }

  speed(nowMs: number): number {
    if (this.lastT === 0 || nowMs - this.lastT > IDLE_MS) {
      this.smooth = { x: 0, y: 0 };
      return 0;
    }
    return Math.hypot(this.smooth.x, this.smooth.y);
  }

  /** Speed of the latest sample, kept after the live readout has gone idle. */
  lastSpeed(): number {
    return Math.hypot(this.smooth.x, this.smooth.y);
  }
}

/** Rod travel in mm for one mouse count, independent of the mouse DPI. */
export function mmPerCount(mouseMm: number, dpi: number, referenceDpi: number): number {
  if (dpi <= 0) return mouseMm;
  return (mouseMm * referenceDpi) / dpi;
}

const STROKE_IDLE_MS = 80;

/** Distance and time of the current mouse stroke, from the first move until a pause. */
export class MouseStroke {
  private start = 0;
  private last = 0;
  private counts = 0;

  reset(): void {
    this.start = 0;
    this.last = 0;
    this.counts = 0;
  }

  note(dx: number, dy: number, t: number): void {
    if (this.start === 0 || t - this.last > STROKE_IDLE_MS) {
      this.start = t;
      this.counts = 0;
    }
    this.last = t;
    this.counts += Math.hypot(dx, dy);
  }

  read(now: number, dpi: number, live = true): { mm: number; ms: number } {
    if (this.start === 0 || dpi <= 0 || (live && now - this.last > STROKE_IDLE_MS)) {
      return { mm: 0, ms: 0 };
    }
    return {
      mm: (this.counts / dpi) * 25.4,
      ms: Math.max(0, (live ? now : this.last) - this.start),
    };
  }
}
