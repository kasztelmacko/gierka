import { expect, test } from 'bun:test';
import {
  createInput,
  createState,
  degToAngle,
  hashState,
  I,
  R,
  rodBase,
  RODS,
  S,
  SLIDE_INPUT_ONE,
  step,
  toUnits,
  type Layout,
  type SimState,
} from '../src/core/index.ts';

interface Command {
  readonly rod: number;
  readonly spin?: number;
  readonly slide?: number;
  readonly hold?: boolean;
}

interface Stroke {
  readonly ticks: number;
  readonly commands?: readonly Command[];
}

interface LockCase {
  readonly name: string;
  readonly layout: Layout;
  readonly ballV?: readonly [number, number];
  readonly pose?: { readonly rod: number; readonly deg: number };
  readonly strokes: readonly Stroke[];
  readonly hash: string;
}

const slideShare = (share: number) => Math.round(share * SLIDE_INPUT_ONE);
const hold = (rod: number, spin = 0, slide = 0): Command => ({ rod, spin, slide, hold: true });

/** team_1 attack. The middle figure sits on the centre line at slide 0. */
const ATTACK = RODS[5].x;
/** team_2 defence has two figures, so slide 120 puts one of them on the centre line. */
const DEFENCE_ON_LINE = 120;
/** Move a goalkeeper off the centre line so a straight kick can be locked on its own. */
const KEEPER_ASIDE = 80;

const CASES: readonly LockCase[] = [
  {
    name: 'normal kick',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 16, commands: [hold(5, -180)] },
      { ticks: 18, commands: [hold(5, 420)] },
      { ticks: 40, commands: [hold(5)] },
    ],
    hash: '4aa43006c1132b0c',
  },
  {
    name: 'high speed kick',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 24, commands: [hold(5, -400)] },
      { ticks: 7, commands: [hold(5, 12000)] },
    ],
    hash: 'a06e78a782a19464',
  },
  {
    name: 'kick onto a held body',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 6: DEFENCE_ON_LINE, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 14, commands: [hold(5, -200), hold(6)] },
      { ticks: 16, commands: [hold(5, 1400), hold(6)] },
      { ticks: 70, commands: [hold(5), hold(6)] },
    ],
    hash: '1e80934d2f0e185c',
  },
  {
    name: 'kick onto an unheld body',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 6: DEFENCE_ON_LINE, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 14, commands: [hold(5, -200)] },
      { ticks: 16, commands: [hold(5, 1400)] },
      { ticks: 70, commands: [hold(5)] },
    ],
    hash: 'aa3f078870473c07',
  },
  {
    name: 'sideways hit',
    layout: { ball: [ATTACK, 20], rods: { 5: 0 } },
    strokes: [
      { ticks: 10, commands: [hold(5, 0, slideShare(0.2))] },
      { ticks: 30, commands: [hold(5)] },
    ],
    hash: '8123e1898e243537',
  },
  {
    name: 'hit with the side of the figure',
    layout: { ball: [ATTACK + 8, 22], rods: { 5: 0 } },
    strokes: [
      { ticks: 12, commands: [hold(5, 0, slideShare(0.12))] },
      { ticks: 28, commands: [hold(5)] },
    ],
    hash: 'f31f0b05725f7433',
  },
  {
    name: 'ball rolling into a held figure',
    layout: { ball: [250, 0], rods: { 5: 0 } },
    ballV: [-8, 0],
    strokes: [{ ticks: 36, commands: [hold(5)] }],
    hash: 'b2c1d7c3c5b2481e',
  },
  {
    name: 'ball rolling into an unheld figure',
    layout: { ball: [250, 0], rods: { 5: 0 } },
    ballV: [-8, 0],
    strokes: [{ ticks: 36 }],
    hash: 'af84146a0f68db17',
  },
  {
    name: 'ball hitting a held figure from the side',
    layout: { ball: [ATTACK, 28], rods: { 5: 0 } },
    ballV: [0, -6],
    strokes: [{ ticks: 30, commands: [hold(5)] }],
    hash: 'd613994b9e2c86e0',
  },
  {
    name: 'ball hitting an unheld figure from the side',
    layout: { ball: [ATTACK, 28], rods: { 5: 0 } },
    ballV: [0, -6],
    strokes: [{ ticks: 30 }],
    hash: '4a416c806930fdbe',
  },
  {
    name: 'gentle turn',
    layout: { ball: [ATTACK + 23.5, 0], rods: { 5: 0 } },
    strokes: [
      { ticks: 24, commands: [hold(5, 40)] },
      { ticks: 20, commands: [hold(5)] },
    ],
    hash: 'd2633af15e4274bb',
  },
  {
    name: 'high speed kick into the keeper',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 7: 0 } },
    strokes: [
      { ticks: 20, commands: [hold(5, -220)] },
      { ticks: 12, commands: [hold(5, 1800)] },
      { ticks: 36, commands: [hold(5)] },
    ],
    hash: '31cbdc203bab8d99',
  },
  {
    name: 'wall bounce',
    layout: { ball: [0, 300] },
    ballV: [0, 8],
    strokes: [{ ticks: 40 }],
    hash: '5f094ece4472e11c',
  },
  {
    name: 'goal',
    layout: { ball: [500, 40] },
    ballV: [12, 0],
    strokes: [{ ticks: 30 }],
    hash: '6bce83ae3aa1453d',
  },
  {
    name: 'corner return',
    layout: { ball: [540, 320] },
    strokes: [{ ticks: 240 }],
    hash: 'bcd22ce7f50fde67',
  },
  {
    name: 'snake trap and sideways slide',
    layout: { ball: [ATTACK + 65, 0], rods: { 5: 0 } },
    pose: { rod: 5, deg: 65 },
    strokes: [
      { ticks: 100, commands: [hold(5, -40)] },
      { ticks: 20, commands: [hold(5, 0, slideShare(0.012))] },
    ],
    hash: '405f13edea67a8d6',
  },
  {
    name: 'snake shot',
    layout: { ball: [ATTACK + 68, 0], rods: { 5: 0 } },
    pose: { rod: 5, deg: 54 },
    strokes: [
      { ticks: 6, commands: [hold(5, -20)] },
      { ticks: 70, commands: [hold(5, 900)] },
      { ticks: 16, commands: [hold(5)] },
    ],
    hash: 'cef071416a0a5f04',
  },
  {
    name: 'leaning corner slide',
    layout: { ball: [ATTACK + 64, 10], rods: { 5: 0 } },
    pose: { rod: 5, deg: 54 },
    strokes: [{ ticks: 20, commands: [hold(5, 0, slideShare(0.2))] }],
    hash: '4a17c8c4332672e6',
  },
  {
    name: 'wedge against the side wall',
    layout: { ball: [ATTACK, 300], rods: { 5: 60 } },
    strokes: [{ ticks: 40, commands: [hold(5, 0, slideShare(0.1))] }],
    hash: '35c470ff7ca432a3',
  },
  {
    name: 'scooped shot that flies',
    layout: { ball: [ATTACK + 46, 0], rods: { 5: 0 } },
    strokes: [
      { ticks: 7, commands: [hold(5, 3000)] },
      { ticks: 100, commands: [hold(5)] },
    ],
    hash: '9801fb40a28e8f78',
  },
  {
    name: 'team_2 normal kick',
    layout: { ball: [RODS[2].x - 27, 0], rods: { 2: 0, 0: KEEPER_ASIDE } },
    strokes: [
      { ticks: 16, commands: [hold(2, 180)] },
      { ticks: 18, commands: [hold(2, -420)] },
      { ticks: 40, commands: [hold(2)] },
    ],
    hash: 'bff44ae916f417bf',
  },
];

function startOf(lock: LockCase): SimState {
  const s = createState(lock.layout);
  if (lock.ballV) {
    s[S.ballVX] = toUnits(lock.ballV[0]);
    s[S.ballVY] = toUnits(lock.ballV[1]);
  }
  if (lock.pose) {
    const angle = degToAngle(lock.pose.deg);
    s[rodBase(lock.pose.rod) + R.angle] = angle;
    s[rodBase(lock.pose.rod) + R.target] = angle;
  }
  return s;
}

function play(lock: LockCase): SimState {
  const s = startOf(lock);
  const input = createInput();
  for (const stroke of lock.strokes) {
    input.fill(0);
    for (const command of stroke.commands ?? []) {
      const base = command.rod * I.size;
      input[base + I.hold] = command.hold === false ? 0 : 1;
      input[base + I.spin] = command.spin ?? 0;
      input[base + I.slide] = command.slide ?? 0;
    }
    for (let i = 0; i < stroke.ticks; i++) step(s, input);
  }
  return s;
}

test('the same inputs always give the same hash', () => {
  for (const lock of CASES) {
    expect(hashState(play(lock))).toBe(hashState(play(lock)));
  }
});

for (const lock of CASES) {
  test(`${lock.name} keeps its locked hash`, () => {
    expect(hashState(play(lock))).toBe(lock.hash);
  });
}
