import { afterEach, expect, test } from 'bun:test';
import {
  createInput,
  createState,
  DEFAULT_TUNE,
  degToAngle,
  hashState,
  I,
  R,
  resetTune,
  rodBase,
  RODS,
  S,
  setTune,
  SLIDE_INPUT_ONE,
  step,
  toUnits,
  type Layout,
  type SimState,
  type Tune,
} from '../src/core/index.ts';

afterEach(() => resetTune());

/** Play uses this cap. The rest of the tune stays at the engine defaults. */
const PLAY_TUNE: Tune = { ...DEFAULT_TUNE, maxSpeed: 7, mouseMm: 0.1 };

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
  readonly tune: Tune;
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
    tune: PLAY_TUNE,
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 16, commands: [hold(5, -180)] },
      { ticks: 18, commands: [hold(5, 420)] },
      { ticks: 40, commands: [hold(5)] },
    ],
    hash: '165933d2d42699da',
  },
  {
    name: 'high speed kick',
    tune: PLAY_TUNE,
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 24, commands: [hold(5, -400)] },
      { ticks: 7, commands: [hold(5, 12000)] },
    ],
    hash: '6c297f8b8ee9320e',
  },
  {
    name: 'kick onto a held body',
    tune: PLAY_TUNE,
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 6: DEFENCE_ON_LINE, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 14, commands: [hold(5, -200), hold(6)] },
      { ticks: 16, commands: [hold(5, 1400), hold(6)] },
      { ticks: 70, commands: [hold(5), hold(6)] },
    ],
    hash: 'c8cf0d4ea8ed35c3',
  },
  {
    name: 'kick onto an unheld body',
    tune: PLAY_TUNE,
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 6: DEFENCE_ON_LINE, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 14, commands: [hold(5, -200)] },
      { ticks: 16, commands: [hold(5, 1400)] },
      { ticks: 70, commands: [hold(5)] },
    ],
    hash: '2d5c7af22132afc4',
  },
  {
    name: 'sideways hit',
    tune: PLAY_TUNE,
    layout: { ball: [ATTACK, 20], rods: { 5: 0 } },
    strokes: [
      { ticks: 10, commands: [hold(5, 0, slideShare(0.2))] },
      { ticks: 30, commands: [hold(5)] },
    ],
    hash: '34be6c7626df183a',
  },
  {
    name: 'hit with the side of the figure',
    tune: PLAY_TUNE,
    layout: { ball: [ATTACK + 8, 22], rods: { 5: 0 } },
    strokes: [
      { ticks: 12, commands: [hold(5, 0, slideShare(0.12))] },
      { ticks: 28, commands: [hold(5)] },
    ],
    hash: '7b9a19948bca47cc',
  },
  {
    name: 'ball rolling into a held figure',
    tune: PLAY_TUNE,
    layout: { ball: [250, 0], rods: { 5: 0 } },
    ballV: [-8, 0],
    strokes: [{ ticks: 36, commands: [hold(5)] }],
    hash: 'f2c13f7034050272',
  },
  {
    name: 'ball rolling into an unheld figure',
    tune: PLAY_TUNE,
    layout: { ball: [250, 0], rods: { 5: 0 } },
    ballV: [-8, 0],
    strokes: [{ ticks: 36 }],
    hash: '5e748f3096cec1f5',
  },
  {
    name: 'ball hitting a held figure from the side',
    tune: PLAY_TUNE,
    layout: { ball: [ATTACK, 28], rods: { 5: 0 } },
    ballV: [0, -6],
    strokes: [{ ticks: 30, commands: [hold(5)] }],
    hash: '95ff96c9d8cb4b8a',
  },
  {
    name: 'ball hitting an unheld figure from the side',
    tune: PLAY_TUNE,
    layout: { ball: [ATTACK, 28], rods: { 5: 0 } },
    ballV: [0, -6],
    strokes: [{ ticks: 30 }],
    hash: '29cd1baf5a0def29',
  },
  {
    name: 'gentle turn',
    tune: PLAY_TUNE,
    layout: { ball: [ATTACK + 23.5, 0], rods: { 5: 0 } },
    strokes: [
      { ticks: 24, commands: [hold(5, 40)] },
      { ticks: 20, commands: [hold(5)] },
    ],
    hash: 'dfad10e4479cd82c',
  },
  {
    name: 'high speed kick into the keeper',
    tune: PLAY_TUNE,
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 7: 0 } },
    strokes: [
      { ticks: 20, commands: [hold(5, -220)] },
      { ticks: 12, commands: [hold(5, 1800)] },
      { ticks: 36, commands: [hold(5)] },
    ],
    hash: '3d69c85471b258dc',
  },
  {
    name: 'wall bounce',
    tune: PLAY_TUNE,
    layout: { ball: [0, 300] },
    ballV: [0, 8],
    strokes: [{ ticks: 40 }],
    hash: 'a7a2fbfc3520730a',
  },
  {
    name: 'goal',
    tune: PLAY_TUNE,
    layout: { ball: [500, 40] },
    ballV: [12, 0],
    strokes: [{ ticks: 30 }],
    hash: 'fe5acbe4a41ee961',
  },
  {
    name: 'corner return',
    tune: PLAY_TUNE,
    layout: { ball: [540, 320] },
    strokes: [{ ticks: 240 }],
    hash: 'd7a688f01f1b0336',
  },
  {
    name: 'snake lean and sideways slide',
    tune: PLAY_TUNE,
    layout: { ball: [ATTACK + 36, 0], rods: { 5: 0 } },
    strokes: [
      { ticks: 700, commands: [hold(5, 18)] },
      { ticks: 20, commands: [hold(5)] },
      { ticks: 20, commands: [hold(5, 0, slideShare(0.012))] },
    ],
    hash: '9362edad5c639b8b',
  },
  {
    name: 'snake shot',
    tune: PLAY_TUNE,
    layout: { ball: [ATTACK + 68, 0], rods: { 5: 0 } },
    pose: { rod: 5, deg: 54 },
    strokes: [
      { ticks: 6, commands: [hold(5)] },
      { ticks: 10, commands: [hold(5, -900)] },
      { ticks: 16, commands: [hold(5)] },
    ],
    hash: '62a76607bbedc289',
  },
  {
    name: 'leaning corner slide',
    tune: PLAY_TUNE,
    layout: { ball: [ATTACK + 64, 10], rods: { 5: 0 } },
    pose: { rod: 5, deg: 54 },
    strokes: [{ ticks: 20, commands: [hold(5, 0, slideShare(0.2))] }],
    hash: 'b593ebf25243ab93',
  },
  {
    name: 'team_2 normal kick',
    tune: PLAY_TUNE,
    layout: { ball: [RODS[2].x - 27, 0], rods: { 2: 0, 0: KEEPER_ASIDE } },
    strokes: [
      { ticks: 16, commands: [hold(2, 180)] },
      { ticks: 18, commands: [hold(2, -420)] },
      { ticks: 40, commands: [hold(2)] },
    ],
    hash: '6e6543ffe83cd421',
  },
  {
    name: 'engine default high speed kick',
    tune: DEFAULT_TUNE,
    layout: { ball: [ATTACK + 27, 0], rods: { 5: 0, 7: KEEPER_ASIDE } },
    strokes: [
      { ticks: 24, commands: [hold(5, -400)] },
      { ticks: 7, commands: [hold(5, 12000)] },
    ],
    hash: '4f1789dd2271663d',
  },
];

function applyTune(tune: Tune): void {
  resetTune();
  setTune(tune);
}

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
  applyTune(lock.tune);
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

const TUNE_KEYS = [
  'mouseBall',
  'mouseMm',
  'maxSpeed',
  'heldSlideResist',
  'heldSpinResist',
  'heldDamping',
  'freeSlideResist',
  'freeSpinResist',
  'freeDamping',
] as const;

/** Tune is part of the lock, so the same mouse path at another setting cannot match. */
function fingerprint(tune: Tune, state: SimState): string {
  const packed = new Int32Array(state.length + TUNE_KEYS.length);
  packed.set(state);
  for (let i = 0; i < TUNE_KEYS.length; i++) {
    packed[state.length + i] = Math.round(tune[TUNE_KEYS[i]] * 1_000_000);
  }
  return hashState(packed);
}

function caseNamed(name: string): LockCase {
  const lock = CASES.find((entry) => entry.name === name);
  if (!lock) throw new Error(name);
  return lock;
}

test('the same parameters and inputs always give the same hash', () => {
  for (const lock of CASES) {
    expect(fingerprint(lock.tune, play(lock))).toBe(fingerprint(lock.tune, play(lock)));
  }
});

for (const lock of CASES) {
  test(`${lock.name} keeps its locked hash`, () => {
    expect(fingerprint(lock.tune, play(lock))).toBe(lock.hash);
  });
}

test('each controllable parameter changes the physics it governs', () => {
  const checks: readonly { key: (typeof TUNE_KEYS)[number]; value: number; scene: string }[] = [
    { key: 'mouseBall', value: 0.7, scene: 'normal kick' },
    { key: 'mouseMm', value: 0.3, scene: 'gentle turn' },
    { key: 'maxSpeed', value: 8, scene: 'high speed kick' },
    { key: 'heldSlideResist', value: 0.4, scene: 'ball hitting a held figure from the side' },
    { key: 'heldSpinResist', value: 0.4, scene: 'ball rolling into a held figure' },
    { key: 'heldDamping', value: 0.2, scene: 'ball rolling into a held figure' },
    { key: 'freeSlideResist', value: 0.4, scene: 'ball hitting an unheld figure from the side' },
    { key: 'freeSpinResist', value: 0.4, scene: 'ball rolling into an unheld figure' },
    { key: 'freeDamping', value: 0.4, scene: 'ball rolling into an unheld figure' },
  ];
  for (const check of checks) {
    const lock = caseNamed(check.scene);
    const baseline = hashState(play(lock));
    const changed = { ...lock, tune: { ...lock.tune, [check.key]: check.value } };
    expect(hashState(play(changed))).not.toBe(baseline);
    expect(fingerprint(changed.tune, play(changed))).not.toBe(fingerprint(lock.tune, play(lock)));
  }
});
