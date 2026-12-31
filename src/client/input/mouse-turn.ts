import { CONFIG } from '../../config.ts';
import { SLIDE_MAX, TICK_RATE } from '../../core/index.ts';
import { HALF_TURN_TRAVEL } from './foot-travel.ts';
import { Hand } from './hand.ts';

const { freeTurns, swipeBreak } = CONFIG.tiredHand;
const FREE_TRAVEL = freeTurns * 2 * HALF_TURN_TRAVEL;
const BREAK_TICKS = swipeBreak * TICK_RATE;
/** Turning back by less than this, 10 degrees, goes on with the same turn. */
const SLACK = HALF_TURN_TRAVEL / 18;

/**
 * Tires the hand on the mouse when it spins a row around. What counts is how far the row turns, so a
 * mouse with a high DPI only gets there sooner.
 */
export class MouseTurn {
  private readonly hand = new Hand();
  /** How far the row has turned one way, less than 0 to the left, and back since then. */
  private turned = 0;
  private back = 0;
  /** Ticks since the row last turned. */
  private still = 0;
  private spun = false;

  get strength(): number {
    return this.hand.strength;
  }

  /** Whether the hand has lost speed. Movement that it does not manage is then lost instead of waiting. */
  get tired(): boolean {
    return this.hand.tired;
  }

  /** How much of this foot travel in mm the hand manages in this tick. */
  limit(mm: number): number {
    const most = this.hand.speed(SLIDE_MAX);
    return Math.max(-most, Math.min(most, mm));
  }

  /**
   * Takes the strength for foot travel that the row really made. Less than one unit of a rod command
   * waits without moving the row, maybe forever, and must not keep the hand from resting.
   */
  spend(travel: number): void {
    const before = this.beyondFree();
    this.follow(travel);
    const cost = this.beyondFree() - before;
    this.still = 0;
    if (cost <= 0) return;
    this.spun = true;
    this.hand.spend(cost);
  }

  private beyondFree(): number {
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

  /** Ends a tick. The hand rests in every one in which it does not spin a row. */
  tick(): void {
    if (this.still++ >= BREAK_TICKS) this.turned = this.back = 0;
    if (!this.spun) this.hand.rest();
    this.spun = false;
  }
}
