import { CONFIG } from '../config.ts';
import { RODS, S, type SimState, TICK_RATE, toMm } from '../core/index.ts';

// The rule that one row may have the ball only for so long. The ball belongs to the row that it is closest to,
// whether that touches it or not, so that waiting beside the ball does not help.

const LIMIT_TICKS = CONFIG.rowLimit.seconds * TICK_RATE;

function rowAt(x: number): number {
  let nearest = 0;
  RODS.forEach((rod, i) => {
    if (Math.abs(x - rod.x) < Math.abs(x - RODS[nearest].x)) nearest = i;
  });
  return nearest;
}

/** Measures how long the ball has been at the same row. */
export class RowClock {
  /** The row with the ball, plus 1, or 0 for none. After the limit it stays until the next ball. */
  row = 0;
  /** The tick in which the ball came to it. */
  since = 0;

  /** Looks at the state after a step without a pause. True once the row has had the ball for too long. */
  follow(state: SimState): boolean {
    const row = rowAt(toMm(state[S.ballX])) + 1;
    if (row !== this.row) {
      this.row = row;
      this.since = state[S.tick];
    }
    return state[S.tick] - this.since >= LIMIT_TICKS;
  }

  stop(): void {
    this.row = this.since = 0;
  }
}
