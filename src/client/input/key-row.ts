import { BALL_ARM, TICK_RATE } from '../../core/index.ts';
import { angleToTravel } from './foot-travel.ts';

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

/** How far a tap leans the leg. Holding the key turns it further, all the way around. */
const FLICK_LEAN = (70 * Math.PI) / 180;
/** Speed of the foot in a flick, and so of the ball it hits. Winding up does not add to it. */
const FLICK_SPEED = perTick(1);
/** The foot trails the hand a little, so it gets this long to arrive before it turns back. */
const ARRIVE_TICKS = 0.02 * TICK_RATE;

/** A row that A or D has set in motion, until it is upright again. */
export class Swing {
  private direction: 1 | -1 = 1;
  /** Ticks since the hand reached the end of the flick. Even a short tap gets there. */
  private arrived = 0;

  flick(direction: 1 | -1): void {
    this.direction = direction;
    this.arrived = 0;
  }

  /** Goes back upright from wherever the leg is, as fast as it was flicked. */
  finish(): void {
    this.arrived = ARRIVE_TICKS;
  }

  /**
   * Foot travel in mm asked for in this tick, positive towards the enemy goal. `angle` is where
   * the leg has been asked to be, in the same direction, and `key` the way of the key that is down.
   */
  ask(angle: number, key: 1 | -1 | 0): number {
    const done = this.arrived >= ARRIVE_TICKS;
    if (done && key !== 0) this.direction = key;
    const upright = uprightNear(angle);
    const travel = angleToTravel(angle);
    const left = (angleToTravel(upright + this.direction * FLICK_LEAN) - travel) * this.direction;
    if (left <= FLICK_SPEED) this.arrived++;
    if (key === this.direction) return key * FLICK_SPEED;
    // A leg that already leans further than a tap stays there until it turns back.
    if (!done) return this.direction * Math.min(Math.max(0, left), FLICK_SPEED);
    const back = angleToTravel(upright) - travel;
    return Math.sign(back) * Math.min(Math.abs(back), FLICK_SPEED);
  }

  /** Whether the flick is over and the leg, at this angle, is upright again. */
  over(angle: number, key: 1 | -1 | 0): boolean {
    const lean = Math.abs(angle - uprightNear(angle));
    return this.arrived >= ARRIVE_TICKS && key === 0 && lean * BALL_ARM < 0.01;
  }
}

/** A tilt starts very slowly, so that a tap turns the leg by a few degrees, and gets quicker too. */
const TILT_START = perTick(0.02);
const TILT_FULL = perTick(0.15);
const TILT_RAMP_TICKS = 0.3 * TICK_RATE;

/** Tilts a row while a key is down, all the way around if need be. The leg stays where the key leaves it. */
export class KeyTilt {
  private direction = 0;
  private ticks = 0;

  /** Foot travel in mm for this tick. A new press starts slowly again. */
  ask(direction: 1 | -1 | 0): number {
    if (direction !== this.direction) this.ticks = 0;
    this.direction = direction;
    const ramp = Math.min(1, this.ticks++ / TILT_RAMP_TICKS);
    return direction * (TILT_START + (TILT_FULL - TILT_START) * ramp);
  }
}

/** The leg may be whole turns away from where it started. */
const uprightNear = (angle: number) => Math.round(angle / (2 * Math.PI)) * 2 * Math.PI;
