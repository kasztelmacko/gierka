import { TICK_RATE } from '../../core/index.ts';

// How the keys move a row: W and S slide it, A and D flick it, or tilt it with Shift. Only
// whole ticks count, so the same key presses always give the same movement.

/** Converts m/s to mm per tick. */
const perTick = (metres: number) => (metres * 1000) / TICK_RATE;

/** A slide starts slowly, so that a tap places the foot, and gets quicker while the key is held. */
const SLIDE_START = perTick(0.25);
const SLIDE_FULL = perTick(1.2);
const SLIDE_RAMP_TICKS = 0.2 * TICK_RATE;
/** Even speed for small adjustments, while Shift is held. */
const SLIDE_FINE = perTick(0.1);

/** Slides a row while a key is down. */
export class KeySlide {
  private direction = 0;
  private ticks = 0;

  /** Slide in mm for this tick. A new direction, or letting go of Shift, starts slowly again. */
  ask(direction: 1 | -1 | 0, fine: boolean): number {
    if (direction !== this.direction || fine) this.ticks = 0;
    this.direction = direction;
    if (fine) return direction * SLIDE_FINE;
    const ramp = Math.min(1, this.ticks++ / SLIDE_RAMP_TICKS);
    return direction * (SLIDE_START + (SLIDE_FULL - SLIDE_START) * ramp);
  }
}

/** Speed of the foot in a flick, and so of the ball it hits. */
const FLICK_SPEED = perTick(1);
/** With Shift it starts very slowly, so that a tap turns the leg by a few degrees, and gets quicker too. */
const TILT_START = perTick(0.02);
const TILT_FULL = perTick(0.15);
const TILT_RAMP_TICKS = 0.3 * TICK_RATE;

/** Turns a row while a key is down, all the way around if need be. The leg stays where the key leaves it. */
export class KeyTurn {
  private direction = 0;
  private ticks = 0;

  /** Foot travel in mm for this tick. A new direction, or pressing Shift, starts a tilt slowly again. */
  ask(direction: 1 | -1 | 0, fine: boolean): number {
    if (direction !== this.direction || !fine) this.ticks = 0;
    this.direction = direction;
    if (!fine) return direction * FLICK_SPEED;
    const ramp = Math.min(1, this.ticks++ / TILT_RAMP_TICKS);
    return direction * (TILT_START + (TILT_FULL - TILT_START) * ramp);
  }
}
