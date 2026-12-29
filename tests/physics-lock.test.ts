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
    hash: 'e56d146b7c9106fd',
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
    hash: '0659308c141e07bb',
  },
  {
    name: 'kick onto an unheld body',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 6: DEFENCE_ON_LINE, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 14, commands: [hold(5, -200)] },
      { ticks: 16, commands: [hold(5, 1400)] },
      { ticks: 70, commands: [hold(5)] },
    ],
    hash: '4c5d52703249cdd1',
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
    hash: 'cb2defba04ee1d77',
  },
  {
    name: 'ball rolling into a held figure',
    layout: { ball: [265, 0], rods: { 5: 0 } },
    ballV: [-8, 0],
    strokes: [{ ticks: 36, commands: [hold(5)] }],
    hash: '1268bab0f91f3c15',
  },
  {
    name: 'ball rolling into an unheld figure',
    layout: { ball: [265, 0], rods: { 5: 0 } },
    ballV: [-8, 0],
    strokes: [{ ticks: 36 }],
    hash: '49f6ede655fd3f0b',
  },
  {
    name: 'ball hitting a held figure from the side',
    layout: { ball: [ATTACK, 28], rods: { 5: 0 } },
    ballV: [0, -6],
    strokes: [{ ticks: 30, commands: [hold(5)] }],
    hash: 'f0059b8f80137be9',
  },
  {
    name: 'ball hitting an unheld figure from the side',
    layout: { ball: [ATTACK, 28], rods: { 5: 0 } },
    ballV: [0, -6],
    strokes: [{ ticks: 30 }],
    hash: 'f90c5e474cf7df13',
  },
  {
    name: 'gentle turn',
    layout: { ball: [ATTACK + 23.5, 0], rods: { 5: 0 } },
    strokes: [
      { ticks: 24, commands: [hold(5, 40)] },
      { ticks: 20, commands: [hold(5)] },
    ],
    hash: '69a9828e84b79a81',
  },
  {
    name: 'high speed kick into the keeper',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 7: 0 } },
    strokes: [
      { ticks: 20, commands: [hold(5, -220)] },
      { ticks: 12, commands: [hold(5, 1800)] },
      { ticks: 36, commands: [hold(5)] },
    ],
    hash: '379d676352a01a73',
  },
  {
    name: 'wall bounce',
    layout: { ball: [0, 300] },
    ballV: [0, 8],
    strokes: [{ ticks: 40 }],
    hash: 'da0958b928a3b782',
  },
  {
    name: 'goal',
    layout: { ball: [540, 40] },
    ballV: [12, 0],
    strokes: [{ ticks: 30 }],
    hash: '39322e134755e829',
  },
  {
    name: 'corner return',
    layout: { ball: [580, 320] },
    strokes: [{ ticks: 240 }],
    hash: '66c11de100624bd3',
  },
  {
    name: 'snake trap and sideways slide',
    layout: { ball: [ATTACK + 65, 0], rods: { 5: 0 } },
    pose: { rod: 5, deg: 65 },
    strokes: [
      { ticks: 100, commands: [hold(5, -40)] },
      { ticks: 20, commands: [hold(5, 0, slideShare(0.012))] },
    ],
    hash: '4c8705278ea90936',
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
    hash: '075505d0cc3522a9',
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
    hash: 'd1e0b3560393f188',
  },
  {
    name: 'team_2 normal kick',
    layout: { ball: [RODS[2].x - 27, 0], rods: { 2: 0, 0: KEEPER_ASIDE } },
    strokes: [
      { ticks: 16, commands: [hold(2, 180)] },
      { ticks: 18, commands: [hold(2, -420)] },
      { ticks: 40, commands: [hold(2)] },
    ],
    hash: 'b3392dccd1e6e841',
  },
  {
    name: 'sliding pass onto the attack',
    layout: { ball: [ATTACK - 40, 0], rods: { 5: 0 } },
    ballV: [12, 0],
    strokes: [{ ticks: 60, commands: [hold(5)] }],
    hash: '7d3077aa3b3b21ce',
  },
  {
    name: 'hard sliding pass onto the attack',
    layout: { ball: [ATTACK - 40, 0], rods: { 5: 0 } },
    ballV: [20, 0],
    strokes: [{ ticks: 60, commands: [hold(5)] }],
    hash: '4e2fdce47ba40235',
  },
  {
    name: 'hard sliding pass onto a leaning attack',
    layout: { ball: [ATTACK - 40, 0], rods: { 5: 0 } },
    ballV: [20, 0],
    pose: { rod: 5, deg: -15 },
    strokes: [{ ticks: 60, commands: [hold(5)] }],
    hash: 'b4e75c1080aa8c84',
  },
  {
    name: 'sliding pass onto the midfield',
    layout: { ball: [RODS[3].x - 40, 0], rods: { 3: 0 } },
    ballV: [8, 0],
    strokes: [{ ticks: 60, commands: [hold(3)] }],
    hash: 'a96f573f7e7d9a50',
  },
  {
    name: 'hard sliding pass onto the midfield',
    layout: { ball: [RODS[3].x - 40, 0], rods: { 3: 0 } },
    ballV: [20, 0],
    strokes: [{ ticks: 60, commands: [hold(3)] }],
    hash: '98730be4069050a9',
  },
  {
    name: 'sliding pass onto the defence',
    layout: { ball: [RODS[1].x - 40, 0], rods: { 1: DEFENCE_ON_LINE } },
    ballV: [12, 0],
    strokes: [{ ticks: 60, commands: [hold(1)] }],
    hash: 'c8a1364ab57dc102',
  },
  {
    name: 'sliding pass onto a row nobody holds',
    layout: { ball: [ATTACK - 40, 0], rods: { 5: 0 } },
    ballV: [12, 0],
    strokes: [{ ticks: 60 }],
    hash: 'a194c963327ebc3b',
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
