import {
  attackSign,
  createInput,
  FIELD_HALF_Y,
  I,
  INPUT_SIZE,
  R,
  RODS,
  rodBase,
  SLIDE_INPUT_ONE,
  type Layout,
  type SimState,
  S,
  type Team,
  TEAM_RODS,
  type TickInput,
  toMm,
} from '../src/core/index.ts';
import { clamp, round } from '../src/core/math.ts';

/** Small seeded generator so that fuzz runs are repeatable. */
export function random(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rod input that changes every few ticks: slides, swings, violent flicks and pauses. */
export function wildInputs(seed: number): () => TickInput {
  const next = random(seed);
  const input = createInput();
  return () => {
    for (let c = 0; c < INPUT_SIZE; c += I.size) {
      if (next() < 0.05) input[c + I.slide] = Math.floor(next() * 20001) - 10000;
      if (next() < 0.1) input[c + I.spin] = Math.floor((next() - 0.5) ** 3 * 60000);
      if (next() < 0.02) input[c + I.hold] = next() < 0.8 ? 1 : 0;
    }
    return input;
  };
}

export const holdRod = (rod: number, spin = 0, slide = 0): TickInput => {
  const input = createInput();
  input[rod * I.size + I.hold] = 1;
  input[rod * I.size + I.spin] = spin;
  input[rod * I.size + I.slide] = slide;
  return input;
};

export const ballX = (s: SimState) => toMm(s[S.ballX]);
export const ballY = (s: SimState) => toMm(s[S.ballY]);

/** Ball centre this far in front of a rod sits just clear of a vertical foot. */
const IN_FRONT = 27;

function onRod(team: Team, slot: number, ballY: number, offsets: readonly number[]): Layout {
  const sign = attackSign(team);
  const rods: Record<number, number> = {};
  offsets.forEach((y, i) => {
    rods[TEAM_RODS[team][i]] = sign * y;
  });
  return {
    ball: [RODS[TEAM_RODS[team][slot]].x + sign * IN_FRONT, sign * ballY],
    rods,
  };
}

/** Older practice starts, kept so locked hashes and wild runs stay the same. */
export const PRACTICE_LAYOUTS: readonly ((team: Team) => Layout)[] = [
  (team) => onRod(team, 3, 55, [0, 0, 0, 55]),
  (team) => onRod(team, 2, 55, [0, 0, 55, 55]),
  (team) => onRod(team, 1, 60, [0, -60, 0, 0]),
  () => ({ ball: [0, 0] }),
];

const OPPONENT_PERIOD = 480;

/** Slides every rod of a team back and forth. The target depends only on the tick. */
export function patternOpponent(state: SimState, team: Team, input: TickInput): void {
  TEAM_RODS[team].forEach((rod, index) => {
    const phase = (state[S.tick] + index * 90) % OPPONENT_PERIOD;
    const wave = (phase < OPPONENT_PERIOD / 2 ? phase : OPPONENT_PERIOD - phase) / (OPPONENT_PERIOD / 4) - 1;
    const range = Math.min(RODS[rod].travel, FIELD_HALF_Y / 5);
    const error = wave * range - toMm(state[rodBase(rod) + R.y]);
    input[rod * I.size + I.slide] = clamp(
      round(error * 12 * (SLIDE_INPUT_ONE / 100)),
      -SLIDE_INPUT_ONE,
      SLIDE_INPUT_ONE,
    );
  });
}
