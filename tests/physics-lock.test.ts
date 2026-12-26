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
    hash: 'c571560ba7fa340f',
  },
  {
    name: 'high speed kick',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 24, commands: [hold(5, -400)] },
      { ticks: 7, commands: [hold(5, 12000)] },
    ],
    hash: '66c895f81c168d79',
  },
  {
    name: 'kick onto a held body',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 6: DEFENCE_ON_LINE, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 14, commands: [hold(5, -200), hold(6)] },
      { ticks: 16, commands: [hold(5, 1400), hold(6)] },
      { ticks: 70, commands: [hold(5), hold(6)] },
    ],
    hash: '0f57060b0b5ab3d3',
  },
  {
    name: 'kick onto an unheld body',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 6: DEFENCE_ON_LINE, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 14, commands: [hold(5, -200)] },
      { ticks: 16, commands: [hold(5, 1400)] },
      { ticks: 70, commands: [hold(5)] },
    ],
    hash: '604f6a10c5a10a2e',
  },
  {
    name: 'sideways hit',
    layout: { ball: [ATTACK, 20], rods: { 5: 0 } },
    strokes: [
      { ticks: 10, commands: [hold(5, 0, slideShare(0.2))] },
      { ticks: 30, commands: [hold(5)] },
    ],
    hash: '0782e62073c7cc4f',
  },
  {
    name: 'hit with the side of the figure',
    layout: { ball: [ATTACK + 8, 22], rods: { 5: 0 } },
    strokes: [
      { ticks: 12, commands: [hold(5, 0, slideShare(0.12))] },
      { ticks: 28, commands: [hold(5)] },
    ],
    hash: '4a260abf9955c355',
  },
  {
    name: 'ball rolling into a held figure',
    layout: { ball: [250, 0], rods: { 5: 0 } },
    ballV: [-8, 0],
    strokes: [{ ticks: 36, commands: [hold(5)] }],
    hash: '80936c2b309420de',
  },
  {
    name: 'ball rolling into an unheld figure',
    layout: { ball: [250, 0], rods: { 5: 0 } },
    ballV: [-8, 0],
    strokes: [{ ticks: 36 }],
    hash: 'f548c2fa30baa992',
  },
  {
    name: 'ball hitting a held figure from the side',
    layout: { ball: [ATTACK, 28], rods: { 5: 0 } },
    ballV: [0, -6],
    strokes: [{ ticks: 30, commands: [hold(5)] }],
    hash: '68a5f4edad099fb9',
  },
  {
    name: 'ball hitting an unheld figure from the side',
    layout: { ball: [ATTACK, 28], rods: { 5: 0 } },
    ballV: [0, -6],
    strokes: [{ ticks: 30 }],
    hash: 'c0e6730e8331f4d9',
  },
  {
    name: 'gentle turn',
    layout: { ball: [ATTACK + 23.5, 0], rods: { 5: 0 } },
    strokes: [
      { ticks: 24, commands: [hold(5, 40)] },
      { ticks: 20, commands: [hold(5)] },
    ],
    hash: '739af13024ec2178',
  },
  {
    name: 'high speed kick into the keeper',
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 7: 0 } },
    strokes: [
      { ticks: 20, commands: [hold(5, -220)] },
      { ticks: 12, commands: [hold(5, 1800)] },
      { ticks: 36, commands: [hold(5)] },
    ],
    hash: 'c3378556132cff96',
  },
  {
    name: 'wall bounce',
    layout: { ball: [0, 300] },
    ballV: [0, 8],
    strokes: [{ ticks: 40 }],
    hash: '0cfcdced85689f72',
  },
  {
    name: 'goal',
    layout: { ball: [500, 40] },
    ballV: [12, 0],
    strokes: [{ ticks: 30 }],
    hash: '9ea982707dc90661',
  },
  {
    name: 'corner return',
    layout: { ball: [540, 320] },
    strokes: [{ ticks: 240 }],
    hash: '2d32ec808fa6bfce',
  },
  {
    name: 'snake trap and sideways slide',
    layout: { ball: [ATTACK + 65, 0], rods: { 5: 0 } },
    pose: { rod: 5, deg: 65 },
    strokes: [
      { ticks: 100, commands: [hold(5, -40)] },
      { ticks: 20, commands: [hold(5, 0, slideShare(0.012))] },
    ],
    hash: '18f0cd6eb45bb19e',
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
    hash: '287258a16d7f4de6',
  },
  {
    name: 'leaning corner slide',
    layout: { ball: [ATTACK + 64, 10], rods: { 5: 0 } },
    pose: { rod: 5, deg: 54 },
    strokes: [{ ticks: 20, commands: [hold(5, 0, slideShare(0.2))] }],
    hash: 'cad791dde477255b',
  },
  {
    name: 'wedge against the side wall',
    layout: { ball: [ATTACK, 300], rods: { 5: 60 } },
    strokes: [{ ticks: 40, commands: [hold(5, 0, slideShare(0.1))] }],
    hash: 'e5f99308665a59bc',
  },
  {
    name: 'team_2 normal kick',
    layout: { ball: [RODS[2].x - 27, 0], rods: { 2: 0, 0: KEEPER_ASIDE } },
    strokes: [
      { ticks: 16, commands: [hold(2, 180)] },
      { ticks: 18, commands: [hold(2, -420)] },
      { ticks: 40, commands: [hold(2)] },
    ],
    hash: '68d9c80e30f8c252',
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
