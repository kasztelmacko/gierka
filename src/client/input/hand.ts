import { CONFIG } from '../../config.ts';
import { speedPerTick, TICK_RATE } from '../../core/index.ts';
import { HALF_TURN_TRAVEL } from './foot-travel.ts';

const { speed, travel: TIRE_TRAVEL, rest, slowerBelow: SLOWER_BELOW, freeTurns, turnBreak } = CONFIG.tiredHand;
const TIRED_SPEED = speedPerTick(speed);
const REST_TICKS = rest * TICK_RATE;
const FREE_TRAVEL = freeTurns * 2 * HALF_TURN_TRAVEL;
const BREAK_TICKS = turnBreak * TICK_RATE;
/** Turning back by less than this, 10 degrees, goes on with the same turn. */
const SLACK = HALF_TURN_TRAVEL / 18;

/**
 * The strength of a hand, which turning a row over and over uses up. The hand on the keys and the one
 * on the mouse have one each. It belongs to the hand, so picking another row does not bring it back.
 * The first part of a turn one way is free, so that only spinning tires a hand, and moving to and fro does not.
 */
export class Hand {
  private left = 1;
  /** How far the row has turned one way, less than 0 to the left, and back since then. */
  private turned = 0;
  private back = 0;
  /** Ticks since the row last turned. */
  private still = 0;
  private spun = false;

  /** What is left of the strength, from 1 when rested down to 0. */
  get strength(): number {
    return this.left;
  }

  /** Whether it has lost speed. */
  get tired(): boolean {
    return this.left < SLOWER_BELOW;
  }

  /** What is left of this speed of the foot. */
  speed(full: number): number {
    return TIRED_SPEED + (full - TIRED_SPEED) * Math.min(1, this.left / SLOWER_BELOW);
  }

  /**
   * Takes the strength for turning the foot this far, in mm and less than 0 to the left. With 0 the turn goes on
   * at no cost.
   */
  spend(travel: number): void {
    const before = this.beyondFree();
    this.follow(travel);
    const cost = this.beyondFree() - before;
    this.still = 0;
    if (travel === 0 ? before === 0 : cost <= 0) return;
    this.spun = true;
    this.left = Math.max(0, this.left - cost / TIRE_TRAVEL);
  }

  private beyondFree(): number {
    return Math.max(0, Math.abs(this.turned) - FREE_TRAVEL);
  }

  private follow(travel: number): void {
    if (travel * this.turned >= 0) {
      this.turned += travel;
      if (travel !== 0) this.back = 0;
      return;
    }
    this.back += travel;
    if (Math.abs(this.back) < SLACK) return;
    this.turned = this.back;
    this.back = 0;
  }

  /** Ends a tick. The hand rests in every one in which it does not spin a row. */
  tick(): void {
    if (this.still++ >= BREAK_TICKS) this.turned = this.back = 0;
    if (!this.spun) this.left = Math.min(1, this.left + 1 / REST_TICKS);
    this.spun = false;
  }
}
