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

/** Slide in mm for a tick, when the key has been down for this many ticks. */
export const keySlide = (ticks: number): number =>
  SLIDE_START + (SLIDE_FULL - SLIDE_START) * Math.min(1, ticks / SLIDE_RAMP_TICKS);

/** How far a flick leans the leg. The ball passes under a foot that is held there. */
const FLICK_LEAN = (70 * Math.PI) / 180;
/**
 * Top speed of a flick. A key asks for a perfect swing every time, so it is kept below
 * what a good mouse shot reaches. The weight of the row limits it further.
 */
const FLICK_SPEED = perTick(4);
/** The foot comes back upright at this speed once the key is let go. */
const RETURN_SPEED = perTick(1);
/** A flick lasts at least this long, enough for the widest swing, so a short tap shoots just as hard. */
const FLICK_TICKS = 0.06 * TICK_RATE;

/** A row that A or D has set in motion, until it is upright again. */
export class Swing {
  private ticks = 0;

  constructor(private direction: 1 | -1) {}

  flick(direction: 1 | -1): void {
    this.direction = direction;
    this.ticks = 0;
  }

  /**
   * Foot travel in mm asked for in this tick, positive towards the enemy goal. `angle` is where
   * the leg has been asked to be, in the same direction, and `key` the flick key that is down.
   */
  ask(angle: number, key: 1 | -1 | 0): number {
    if (this.ticks >= FLICK_TICKS && key !== 0) this.direction = key;
    const flicking = this.ticks < FLICK_TICKS || key !== 0;
    this.ticks++;
    const upright = Math.round(angle / (2 * Math.PI)) * 2 * Math.PI;
    let goal = upright;
    if (flicking) {
      goal += this.direction * FLICK_LEAN;
      // A leg that already leans further stays there. A flick never swings the other way.
      if ((goal - angle) * this.direction < 0) goal = angle;
    }
    const distance = angleToTravel(goal) - angleToTravel(angle);
    const speed = flicking ? FLICK_SPEED : RETURN_SPEED;
    return Math.sign(distance) * Math.min(Math.abs(distance), speed);
  }

  /** Whether the flick is over and the leg, at this angle, is upright again. */
  over(angle: number, key: 1 | -1 | 0): boolean {
    const lean = angle - Math.round(angle / (2 * Math.PI)) * 2 * Math.PI;
    return this.ticks >= FLICK_TICKS && key === 0 && Math.abs(lean) * BALL_ARM < 0.01;
  }
}
