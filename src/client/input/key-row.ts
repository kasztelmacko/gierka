import { BALL_ARM, TICK_RATE } from '../../core/index.ts';
import { angleToTravel } from './foot-travel.ts';

// How the keys move a row: W and S slide it, A and D flick it. Only whole ticks count,
// so the same key presses always give the same movement.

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

/** How far a flick leans the leg. The ball passes under a foot that is held there. */
const FLICK_LEAN = (70 * Math.PI) / 180;
/** Speed of the foot in a flick, and so of the ball it hits. Winding up does not add to it. */
const FLICK_FAST = perTick(2);
/** The same while Shift is held. */
const FLICK_SLOW = perTick(1);
/** The foot comes back upright at this speed once the key is let go. */
const RETURN_SPEED = perTick(1);
/** The foot trails the hand a little, so it gets this long to arrive before it turns back. */
const ARRIVE_TICKS = 0.02 * TICK_RATE;

/** A row that A or D has set in motion, until it is upright again. */
export class Swing {
  private direction: 1 | -1 = 1;
  private speed = 0;
  /** Ticks since the hand reached the end of the flick. Even a short tap gets there. */
  private arrived = 0;

  /** The speed is settled here, so letting go of Shift during the swing changes nothing. */
  flick(direction: 1 | -1, slow: boolean): void {
    this.direction = direction;
    this.speed = slow ? FLICK_SLOW : FLICK_FAST;
    this.arrived = 0;
  }

  /** Goes back upright from wherever the leg is. */
  finish(): void {
    this.arrived = ARRIVE_TICKS;
  }

  /**
   * Foot travel in mm asked for in this tick, positive towards the enemy goal. `angle` is where
   * the leg has been asked to be, in the same direction, and `key` the flick key that is down.
   */
  ask(angle: number, key: 1 | -1 | 0): number {
    const done = this.arrived >= ARRIVE_TICKS;
    if (done && key !== 0) this.direction = key;
    const flicking = !done || key !== 0;
    let goal = uprightNear(angle);
    if (flicking) {
      goal += this.direction * FLICK_LEAN;
      // A leg that already leans further stays there. A flick never swings the other way.
      if ((goal - angle) * this.direction < 0) goal = angle;
    }
    const distance = angleToTravel(goal) - angleToTravel(angle);
    const speed = flicking ? this.speed : RETURN_SPEED;
    if (flicking && Math.abs(distance) <= speed) this.arrived++;
    return Math.sign(distance) * Math.min(Math.abs(distance), speed);
  }

  /** Whether the flick is over and the leg, at this angle, is upright again. */
  over(angle: number, key: 1 | -1 | 0): boolean {
    const lean = Math.abs(angle - uprightNear(angle));
    return this.arrived >= ARRIVE_TICKS && key === 0 && lean * BALL_ARM < 0.01;
  }
}

/** The leg may be whole turns away from where it started. */
const uprightNear = (angle: number) => Math.round(angle / (2 * Math.PI)) * 2 * Math.PI;
