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
/** What is left of it when the hand is tired. */
const TIRED_SPEED = perTick(0.2);
/** Flicking for this long tires a rested hand completely. */
const TIRE_TICKS = 0.8 * TICK_RATE;
/** Without a flick for this long it is fully rested again. */
const REST_TICKS = 4 * TICK_RATE;
/** Above this share of its strength the hand flicks at full speed. That is one full turn. */
const FULL_SPEED_ABOVE = 0.5;
/** Even the shortest tap costs as much as this, so many tiny ones are no way around it. */
const TAP_TICKS = 0.05 * TICK_RATE;
/** With Shift it starts very slowly, so that a tap turns the leg by a few degrees, and gets quicker too. */
const TILT_START = perTick(0.02);
const TILT_FULL = perTick(0.15);
const TILT_RAMP_TICKS = 0.3 * TICK_RATE;

/**
 * Turns a row while a key is down, all the way around if need be. The leg stays where the key leaves it.
 * Flicking over and over tires the hand, which makes the flicks slower until it has rested. The
 * strength belongs to the hand, so picking another row does not bring it back.
 */
export class KeyTurn {
  private direction = 0;
  private ticks = 0;
  private flicked = 0;
  private left = 1;

  /** What is left of the strength of the hand, from 1 when rested down to 0. */
  get strength(): number {
    return this.left;
  }

  /** Foot travel in mm for this tick. A new direction, or pressing Shift, starts a tilt slowly again. */
  ask(direction: 1 | -1 | 0, fine: boolean): number {
    if (direction !== this.direction || !fine) this.ticks = 0;
    if (direction !== this.direction) this.flicked = 0;
    this.direction = direction;
    if (direction === 0 || fine) {
      this.flicked = 0;
      this.left = Math.min(1, this.left + 1 / REST_TICKS);
    }
    if (!fine) return direction === 0 ? 0 : direction * this.flick();
    const ramp = Math.min(1, this.ticks++ / TILT_RAMP_TICKS);
    return direction * (TILT_START + (TILT_FULL - TILT_START) * ramp);
  }

  /** Speed of a flick in this tick, which costs strength. */
  private flick(): number {
    const speed = TIRED_SPEED + (FLICK_SPEED - TIRED_SPEED) * Math.min(1, this.left / FULL_SPEED_ABOVE);
    // A tap is paid for at once, and holding the key on from then on.
    let cost = 0;
    if (this.flicked === 0) cost = TAP_TICKS;
    else if (this.flicked >= TAP_TICKS) cost = 1;
    this.flicked++;
    this.left = Math.max(0, this.left - cost / TIRE_TICKS);
    return speed;
  }
}
