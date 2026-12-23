import { FIELD_HALF_Y, RODS, SLIDE_INPUT_ONE, type Team, TEAM_RODS } from './constants.ts';
import { I, type TickInput } from './input.ts';
import { clamp, round } from './math.ts';
import { R, rodBase, S, type SimState, toMm } from './state.ts';

export type OpponentMode = 'still' | 'pattern';

const PERIOD = 480;

/**
 * Slides every rod of a team back and forth. The target depends only on the
 * tick, so retrying a situation meets the same defence at the same moment.
 */
export function patternOpponent(s: SimState, team: Team, out: TickInput): void {
  TEAM_RODS[team].forEach((rod, i) => {
    const phase = (s[S.tick] + i * 90) % PERIOD;
    const wave = (phase < PERIOD / 2 ? phase : PERIOD - phase) / (PERIOD / 4) - 1;
    const range = Math.min(RODS[rod].travel, FIELD_HALF_Y / 5);
    const error = wave * range - toMm(s[rodBase(rod) + R.y]);
    out[rod * I.size + I.slide] = clamp(round(error * 12 * (SLIDE_INPUT_ONE / 100)), -SLIDE_INPUT_ONE, SLIDE_INPUT_ONE);
  });
}
