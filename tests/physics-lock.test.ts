import { expect, test } from 'bun:test';
import {
  createInput,
  createState,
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
import { degToAngle, STEPS } from './helpers.ts';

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
    hash: '1d4e4e9ea42c5e0a',
  },
  {
    name: 'high speed kick',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 24, commands: [hold(5, -400)] },
      { ticks: 20, commands: [hold(5, 12000)] },
    ],
    hash: 'fb19f40e56c4572b',
  },
  {
    name: 'kick onto a held body',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 6: DEFENCE_ON_LINE, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 14, commands: [hold(5, -200), hold(6)] },
      { ticks: 16, commands: [hold(5, 1400), hold(6)] },
      { ticks: 70, commands: [hold(5), hold(6)] },
    ],
    hash: 'fe8222c6e80bb1ce',
  },
  {
    name: 'kick onto an unheld body',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 6: DEFENCE_ON_LINE, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 14, commands: [hold(5, -200)] },
      { ticks: 16, commands: [hold(5, 1400)] },
      { ticks: 70, commands: [hold(5)] },
    ],
    hash: '09d65cb2f8dec6ca',
  },
  {
    name: 'sideways hit',
    layout: { ball: [ATTACK, 20], rods: { 5: 0 } },
    strokes: [
      { ticks: 10, commands: [hold(5, 0, slideShare(0.2))] },
      { ticks: 30, commands: [hold(5)] },
    ],
    hash: '1909fbb6a9e19666',
  },
  {
    name: 'hit with the side of the figure',
    layout: { ball: [ATTACK + 8, 22], rods: { 5: 0 } },
    strokes: [
      { ticks: 12, commands: [hold(5, 0, slideShare(0.12))] },
      { ticks: 28, commands: [hold(5)] },
    ],
    hash: 'a93e818a843a9368',
  },
  {
    name: 'ball rolling into a held figure',
    layout: { ball: [265, 0], rods: { 5: 0 } },
    ballV: [-8, 0],
    strokes: [{ ticks: 36, commands: [hold(5)] }],
    hash: 'ece1c2f5795e4ddb',
  },
  {
    name: 'ball rolling into an unheld figure',
    layout: { ball: [265, 0], rods: { 5: 0 } },
    ballV: [-8, 0],
    strokes: [{ ticks: 36 }],
    hash: 'c39bb4d6e46e941e',
  },
  {
    name: 'ball hitting a held figure from the side',
    layout: { ball: [ATTACK, 28], rods: { 5: 0 } },
    ballV: [0, -6],
    strokes: [{ ticks: 30, commands: [hold(5)] }],
    hash: '0c9633d4f11c82fc',
  },
  {
    name: 'ball hitting an unheld figure from the side',
    layout: { ball: [ATTACK, 28], rods: { 5: 0 } },
    ballV: [0, -6],
    strokes: [{ ticks: 30 }],
    hash: 'f0ba620eb3c35421',
  },
  {
    name: 'gentle turn',
    layout: { ball: [ATTACK + 23.5, 0], rods: { 5: 0 } },
    strokes: [
      { ticks: 24, commands: [hold(5, 40)] },
      { ticks: 20, commands: [hold(5)] },
    ],
    hash: '26e60e5ce1093a49',
  },
  {
    name: 'high speed kick into the keeper',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 7: 0 } },
    strokes: [
      { ticks: 20, commands: [hold(5, -220)] },
      { ticks: 12, commands: [hold(5, 1800)] },
      { ticks: 36, commands: [hold(5)] },
    ],
    hash: 'cedfef90e1285b3c',
  },
  {
    name: 'wall bounce',
    layout: { ball: [0, 300] },
    ballV: [0, 8],
    strokes: [{ ticks: 40 }],
    hash: 'd11705d5dd1be987',
  },
  {
    name: 'goal',
    layout: { ball: [540, 40] },
    ballV: [12, 0],
    strokes: [{ ticks: 30 }],
    hash: 'b3007e529c1ef1ac',
  },
  {
    name: 'corner return',
    layout: { ball: [580, 320] },
    strokes: [{ ticks: 240 }],
    hash: 'c41cb0bf79e7977c',
  },
  {
    name: 'snake trap and sideways slide',
    layout: { ball: [ATTACK + 65, 0], rods: { 5: 0 } },
    pose: { rod: 5, deg: 65 },
    strokes: [
      { ticks: 100, commands: [hold(5, -40)] },
      { ticks: 20, commands: [hold(5, 0, slideShare(0.012))] },
    ],
    hash: '498856746ae881d1',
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
    hash: 'b5bfd1d9357f8967',
  },
  {
    name: 'leaning corner slide',
    layout: { ball: [ATTACK + 64, 10], rods: { 5: 0 } },
    pose: { rod: 5, deg: 51 },
    strokes: [{ ticks: 20, commands: [hold(5, 0, slideShare(0.2))] }],
    hash: '738b8051bc078ef3',
  },
  {
    name: 'wedge against the side wall',
    layout: { ball: [ATTACK, 300], rods: { 5: 60 } },
    strokes: [{ ticks: 40, commands: [hold(5, 0, slideShare(0.1))] }],
    hash: '9557e5e78976316a',
  },
  {
    name: 'scooped shot that flies',
    layout: { ball: [ATTACK + 46, 0], rods: { 5: 0 } },
    strokes: [
      { ticks: 7, commands: [hold(5, 3000)] },
      { ticks: 100, commands: [hold(5)] },
    ],
    hash: '9116001d028893f4',
  },
  {
    name: 'team_2 normal kick',
    layout: { ball: [RODS[2].x - 27, 0], rods: { 2: 0, 0: KEEPER_ASIDE } },
    strokes: [
      { ticks: 16, commands: [hold(2, 180)] },
      { ticks: 18, commands: [hold(2, -420)] },
      { ticks: 40, commands: [hold(2)] },
    ],
    hash: '0121092bc194a338',
  },
  {
    name: 'sliding pass onto the attack',
    layout: { ball: [ATTACK - 40, 0], rods: { 5: 0 } },
    ballV: [12, 0],
    strokes: [{ ticks: 60, commands: [hold(5)] }],
    hash: 'e79d9314bf37b480',
  },
  {
    name: 'hard sliding pass onto the attack',
    layout: { ball: [ATTACK - 40, 0], rods: { 5: 0 } },
    ballV: [20, 0],
    strokes: [{ ticks: 60, commands: [hold(5)] }],
    hash: '4fd4686d952f71e3',
  },
  {
    name: 'hard sliding pass onto a leaning attack',
    layout: { ball: [ATTACK - 40, 0], rods: { 5: 0 } },
    ballV: [20, 0],
    pose: { rod: 5, deg: -15 },
    strokes: [{ ticks: 60, commands: [hold(5)] }],
    hash: 'cc43625df542d0a3',
  },
  {
    name: 'sliding pass onto the midfield',
    layout: { ball: [RODS[3].x - 40, 0], rods: { 3: 0 } },
    ballV: [8, 0],
    strokes: [{ ticks: 60, commands: [hold(3)] }],
    hash: '998c3bf8e80eeb55',
  },
  {
    name: 'hard sliding pass onto the midfield',
    layout: { ball: [RODS[3].x - 40, 0], rods: { 3: 0 } },
    ballV: [20, 0],
    strokes: [{ ticks: 60, commands: [hold(3)] }],
    hash: '87c88abf0b8708fa',
  },
  {
    name: 'sliding pass onto the defence',
    layout: { ball: [RODS[1].x - 40, 0], rods: { 1: DEFENCE_ON_LINE } },
    ballV: [12, 0],
    strokes: [{ ticks: 60, commands: [hold(1)] }],
    hash: '62cc3fdd68ba2d09',
  },
  {
    name: 'sliding pass onto a row nobody holds',
    layout: { ball: [ATTACK - 40, 0], rods: { 5: 0 } },
    ballV: [12, 0],
    strokes: [{ ticks: 60 }],
    hash: 'fd0a3c92fb742b11',
  },
];

function startOf(lock: LockCase): SimState {
  const s = createState(lock.layout);
  if (lock.ballV) {
    s[S.ballVX] = toUnits(lock.ballV[0] / STEPS);
    s[S.ballVY] = toUnits(lock.ballV[1] / STEPS);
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
      input[base + I.spin] = (command.spin ?? 0) / STEPS;
      input[base + I.slide] = command.slide ?? 0;
    }
    for (let i = 0; i < stroke.ticks * STEPS; i++) step(s, input);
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
