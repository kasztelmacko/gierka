import { CONFIG } from '../../config.ts';
import { speedPerTick, TICK_RATE } from '../../core/index.ts';

const { speed, travel: TIRE_TRAVEL, rest, slowerBelow: SLOWER_BELOW } = CONFIG.tiredHand;
const TIRED_SPEED = speedPerTick(speed);
const REST_TICKS = rest * TICK_RATE;

/**
 * The strength of a hand, which turning a row over and over uses up. The hand on the keys and the one
 * on the mouse have one each. It belongs to the hand, so picking another row does not bring it back.
 */
export class Hand {
  private left = 1;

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

  /** Takes the strength for turning the foot this far, in mm. */
  spend(travel: number): void {
    this.left = Math.max(0, this.left - travel / TIRE_TRAVEL);
  }

  /** One tick of rest. */
  rest(): void {
    this.left = Math.min(1, this.left + 1 / REST_TICKS);
  }
}
