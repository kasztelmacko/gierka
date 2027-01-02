import {
  attackSign,
  BALL_R,
  createInput,
  I,
  INPUT_SIZE,
  numbersFrom,
  R,
  RAD_PER_UNIT,
  ROD_HEIGHT,
  RODS,
  rodBase,
  type Layout,
  type SimState,
  SLIDE_INPUT_ONE,
  S,
  type Team,
  TEAM_RODS,
  TICK_RATE,
  type TickInput,
  toMm,
  TURN,
} from '../src/core/index.ts';
import { type Contact, createContact, PART_COUNT, partContact } from '../src/core/collision.ts';
import { cos, sin } from '../src/core/math.ts';

/**
 * Speeds, turns and times in the tests are written for 240 ticks per second.
 * One such tick is this many real ones.
 */
export const STEPS = TICK_RATE / 240;

export const degToAngle = (deg: number) => Math.floor((deg * TURN) / 360);

/** Seeded, so that fuzz runs are repeatable. */
export const random = numbersFrom;

const between = (next: () => number, limit: number) => Math.round((next() * 2 - 1) * limit);

/** Input for one step that moves all eight rows. */
export function anyInput(next: () => number, slide = SLIDE_INPUT_ONE, turn = 32767) {
  const input = createInput();
  for (let i = 0; i < INPUT_SIZE; i += I.size) {
    input[i + I.slide] = between(next, slide);
    input[i + I.spin] = between(next, turn);
    input[i + I.hold] = next() < 0.5 ? 1 : 0;
  }
  return input;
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

/** In mm per tick. */
export const ballSpeed = (s: SimState) =>
  Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY]), toMm(s[S.ballVZ]));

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

const contact = createContact();

/** Ball on the pitch against the leg of a figure at this lean. */
export function legContact(dx: number, dy: number, sinA: number, cosA: number, out: Contact): void {
  partContact(0, dx, dy, BALL_R - ROD_HEIGHT, sinA, cosA, out);
}

/** Smallest gap between the ball and any figure, or those of one rod, in mm. */
export function figureGap(s: SimState, only?: number): number {
  let gap = Infinity;
  RODS.forEach(({ x, count, spacing }, rod) => {
    if (only !== undefined && rod !== only) return;
    const angle = s[rodBase(rod) + R.angle] * RAD_PER_UNIT;
    const dx = ballX(s) - x;
    const dz = toMm(s[S.ballZ]) - ROD_HEIGHT;
    for (let i = 0; i < count; i++) {
      const dy = ballY(s) - toMm(s[rodBase(rod) + R.y]) - (i - (count - 1) / 2) * spacing;
      for (let part = 0; part < PART_COUNT; part++) {
        partContact(part, dx, dy, dz, sin(angle), cos(angle), contact);
        gap = Math.min(gap, contact.gap);
      }
    }
  });
  return gap;
}
