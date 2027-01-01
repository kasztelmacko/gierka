import { SLIDE_MAX } from '../../core/index.ts';
import { Hand } from './hand.ts';

/**
 * Tires the hand on the mouse when it spins a row around. What counts is how far the row turns, so a
 * mouse with a high DPI only gets there sooner.
 */
export class MouseTurn {
  private readonly hand = new Hand();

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
    this.hand.spend(travel);
  }

  /** Ends a tick. */
  tick(): void {
    this.hand.tick();
  }
}
