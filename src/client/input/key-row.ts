import { CONFIG } from '../../config.ts';
import { speedPerTick, TICK_RATE } from '../../core/index.ts';
import { Hand } from './hand.ts';

// How the keys move a row: W and S slide it, A and D flick it, or tilt it with Shift. Only
// whole ticks count, so the same key presses always give the same movement.

const { keyboard, tiredHand } = CONFIG;

/** A slide starts slowly, so that a tap places the foot, and gets quicker while the key is held. */
const SLIDE_START = speedPerTick(keyboard.slideStart);
const SLIDE_FULL = speedPerTick(keyboard.slideFull);
const SLIDE_RAMP_TICKS = keyboard.slideRamp * TICK_RATE;
/** Even speed for small adjustments, while Shift is held. */
const SLIDE_FINE = speedPerTick(keyboard.slowSlide);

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
const FLICK_SPEED = speedPerTick(keyboard.flick);
const FLICK_START = keyboard.flickStart / keyboard.flick;
const FLICK_RAMP_TICKS = keyboard.flickRamp * TICK_RATE;
/** Even the shortest tap counts as much as this, so many tiny ones are no way around it. */
const TAP_TICKS = tiredHand.shortestTap * TICK_RATE;
/** With Shift it starts very slowly, so that a tap turns the leg by a few degrees, and gets quicker too. */
const TILT_START = speedPerTick(keyboard.tiltStart);
const TILT_FULL = speedPerTick(keyboard.tiltFull);
const TILT_RAMP_TICKS = keyboard.tiltRamp * TICK_RATE;

/**
 * Turns a row while a key is down, all the way around if need be. The leg stays where the key leaves it.
 * Spinning it one way tires the hand, which makes the flicks slower until it has rested. Flicks to and fro do not.
 */
export class KeyTurn {
  private direction = 0;
  private ticks = 0;
  private flicked = 0;
  private readonly hand = new Hand();

  /** What is left of the strength of the hand, from 1 when rested down to 0. */
  get strength(): number {
    return this.hand.strength;
  }

  /** Foot travel in mm for this tick. A new direction, or pressing Shift, starts a tilt slowly again. */
  ask(direction: 1 | -1 | 0, fine: boolean): number {
    if (direction !== this.direction || !fine) this.ticks = 0;
    if (direction !== this.direction) this.flicked = 0;
    this.direction = direction;
    if (direction === 0 || fine) this.flicked = 0;
    const flick = direction === 0 || fine ? 0 : this.flick(direction);
    this.hand.tick();
    if (!fine) return flick;
    const ramp = Math.min(1, this.ticks++ / TILT_RAMP_TICKS);
    return direction * (TILT_START + (TILT_FULL - TILT_START) * ramp);
  }

  /** Foot travel of a flick in this tick, which costs strength once the row spins. */
  private flick(direction: 1 | -1): number {
    const ramp = Math.min(1, this.flicked / FLICK_RAMP_TICKS);
    const speed = this.hand.speed(FLICK_SPEED) * (FLICK_START + (1 - FLICK_START) * ramp * ramp);
    // A tired hand pays as much for the time as a rested one. A tap is paid for at once, and holding the key on from then on.
    let cost = 0;
    if (this.flicked === 0) cost = TAP_TICKS;
    else if (this.flicked >= TAP_TICKS) cost = 1;
    this.flicked++;
    this.hand.spend(direction * cost * FLICK_SPEED);
    return direction * speed;
  }
}
