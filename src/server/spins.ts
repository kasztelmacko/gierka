import { CONFIG } from '../config.ts';
import { R, ROD_COUNT, rodBase, type SimState, TICK_RATE, TURN } from '../core/index.ts';

/** A row that rests for this long starts a new swing. Quick taps of a key therefore make one long one. */
const REST_TICKS = CONFIG.spinFoul.rest * TICK_RATE;
/** Turning this far in one go is a foul. */
const FULL = CONFIG.spinFoul.turns * TURN;
/** Turning back by less than this does not end a swing, as a ball can push a row back a little. */
const SLACK = TURN / 36;

/** One row turning one way. */
class Swing {
  /** How far it has turned, less than 0 to the left. */
  private turned = 0;
  private back = 0;
  private rested = 0;
  /** How far it had turned when it last touched the ball, or null once it is another swing. */
  private atTouch: number | null = null;
  private full = false;

  follow(by: number, touched: boolean): void {
    if (by === 0) {
      if (++this.rested >= REST_TICKS) this.restart(0);
    } else {
      this.rested = 0;
      if (by * this.turned >= 0) {
        this.turned += by;
        this.back = 0;
      } else {
        this.back += by;
        if (Math.abs(this.back) > SLACK) this.restart(this.back);
      }
    }
    const size = Math.abs(this.turned);
    if (touched) {
      this.atTouch = size;
      this.full = size >= FULL;
    } else if (this.atTouch !== null && size - this.atTouch >= FULL) this.full = true;
  }

  private restart(turned: number): void {
    this.turned = turned;
    this.back = 0;
    this.atTouch = null;
  }

  /** Whether the row turned too far in one go, before or after it last touched the ball. */
  get spun(): boolean {
    return this.full;
  }

  forget(): void {
    this.atTouch = null;
    this.full = false;
  }
}

/** Finds out which rows spun around when they hit the ball. */
export class Spins {
  private readonly swings = Array.from({ length: ROD_COUNT }, () => new Swing());
  private readonly angles = new Int32Array(ROD_COUNT);

  /** Looks at the state after a step, in which these rows touched the ball: one bit each. */
  follow(state: SimState, touched: number): void {
    this.swings.forEach((swing, rod) => {
      const angle = state[rodBase(rod) + R.angle];
      let by = angle - this.angles[rod];
      // The stored angle jumps by whole turns.
      by -= Math.round(by / TURN) * TURN;
      this.angles[rod] = angle;
      swing.follow(by, (touched & (1 << rod)) !== 0);
    });
  }

  spun(rod: number): boolean {
    return this.swings[rod].spun;
  }

  /** The ball was thrown in. */
  forget(): void {
    for (const swing of this.swings) swing.forget();
  }
}
