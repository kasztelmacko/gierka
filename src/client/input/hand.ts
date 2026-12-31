import { SLIDE_MAX, TICK_RATE } from '../../core/index.ts';
import { HALF_TURN_TRAVEL } from './foot-travel.ts';

// What tires a hand that turns a row over and over. The hand on the keys and the one on the mouse
// are tired by the same rules, each for itself.

/** Converts m/s to mm per tick. */
export const perTick = (metres: number) => (metres * 1000) / TICK_RATE;

/** Speed of the foot that a completely tired hand has left. */
const TIRED_SPEED = perTick(0.2);
/** Turning the foot this far, in mm, tires a rested hand completely. */
const TIRE_TRAVEL = 800;
/** After this long without tiring it is fully rested again. */
const REST_TICKS = 4 * TICK_RATE;
/** Above this share of its strength the hand has its full speed. That is one full turn. */
const FULL_SPEED_ABOVE = 0.5;

/** The strength of one hand. It belongs to the hand, so picking another row does not bring it back. */
export class Hand {
  private left = 1;

  /** What is left of the strength, from 1 when rested down to 0. */
  get strength(): number {
    return this.left;
  }

  get tired(): boolean {
    return this.left < FULL_SPEED_ABOVE;
  }

  /** Speed that is left of this one, in mm per tick. */
  speed(full: number): number {
    return TIRED_SPEED + (full - TIRED_SPEED) * Math.min(1, this.left / FULL_SPEED_ABOVE);
  }

  /** Takes the strength for turning the foot this far, in mm. */
  spend(travel: number): void {
    this.left = Math.max(0, this.left - travel / TIRE_TRAVEL);
  }

  /** One tick of rest. */
  rest(): void {
    this.left = Math.min(1, this.left + 1 / REST_TICKS);
  }
}

/** The mouse may turn a row this far one way for free: three quarters of a turn. Shots and dribbling stay below it, spinning does not. */
const FREE_TRAVEL = 1.5 * HALF_TURN_TRAVEL;
/** Turning back by less than this goes on with the same turn. */
const SLACK = HALF_TURN_TRAVEL / 18;
/** After this long without turning, a new turn starts. Lifting the mouse for the next swipe is quicker. */
const PAUSE_TICKS = 0.5 * TICK_RATE;

/**
 * Tires the hand on the mouse when it spins a row around. What counts is how far the row turns, so a
 * mouse with a high DPI only gets there sooner.
 */
export class MouseTurn {
  private readonly hand = new Hand();
  /** How far the row has turned one way, less than 0 to the left, and back since then. */
  private turned = 0;
  private back = 0;
  private still = 0;
  private moved = false;
  private spun = false;

  get strength(): number {
    return this.hand.strength;
  }

  /** Whether the hand has lost speed, so that movement beyond the limit is lost instead of waiting. */
  get tired(): boolean {
    return this.hand.tired;
  }

  /** How much of this foot travel in mm the hand manages in this tick. */
  ask(mm: number): number {
    const limit = this.hand.speed(SLIDE_MAX);
    return Math.max(-limit, Math.min(limit, mm));
  }

  /**
   * Takes the strength for foot travel that the row really made. Less than one unit of a rod command
   * waits without moving the row, maybe forever, and must not keep the hand from resting.
   */
  done(travel: number): void {
    this.moved = true;
    const beyond = this.beyond();
    this.follow(travel);
    const cost = this.beyond() - beyond;
    if (cost > 0) {
      this.spun = true;
      this.hand.spend(cost);
    }
  }

  private beyond(): number {
    return Math.max(0, Math.abs(this.turned) - FREE_TRAVEL);
  }

  private follow(travel: number): void {
    if (travel * this.turned >= 0) {
      this.turned += travel;
      this.back = 0;
      return;
    }
    this.back += travel;
    if (Math.abs(this.back) < SLACK) return;
    this.turned = this.back;
    this.back = 0;
  }

  /** Ends a tick, after all that was done in it. The hand rests in every tick in which it does not spin a row. */
  tick(): void {
    this.still = this.moved ? 0 : this.still + 1;
    if (this.still >= PAUSE_TICKS) this.turned = this.back = 0;
    if (!this.spun) this.hand.rest();
    this.moved = this.spun = false;
  }
}
