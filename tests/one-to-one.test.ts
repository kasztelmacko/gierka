import { describe, expect, test } from 'bun:test';
import { angleToTravel, travelToAngle } from '../src/client/input/foot-travel.ts';
import { InputQueue } from '../src/client/input/queue.ts';
import { RodControls } from '../src/client/input/rod-controls.ts';
import { MM_PER_COUNT as USUAL_TRAVEL, travelShare, withSensitivity } from '../src/client/input/sensitivity.ts';
import {
  BALL_R,
  createInput,
  createState,
  degToAngle,
  FOOT_BOUNCE,
  GRAVITY,
  hashState,
  R,
  RAD_PER_UNIT,
  rodBase,
  S,
  step,
  TICK_RATE,
  toMm,
  toUnits,
  WALL_BOUNCE,
} from '../src/core/index.ts';
import { createContact } from '../src/core/collision.ts';
import { figureGap, holdRod, legContact, random, STEPS } from './helpers.ts';

const TICK_MS = 1000 / TICK_RATE;
const MM_PER_COUNT = 0.1;
const metresPerSecond = (mmPerTick: number) => (mmPerTick * TICK_RATE) / 1000;
const ballSpeed = (s: Int32Array) =>
  metresPerSecond(Math.hypot(toMm(s[S.ballVX]), toMm(s[S.ballVY])));

/** Moves a mouse at a steady speed, through the real queue and controls. Returns the state after it. */
function sweep(axis: 'turn' | 'slide', speed: number, reportHz: number) {
  const s =
    axis === 'turn'
      ? createState({ ball: [251, 0], rods: { 7: 80 } })
      : createState({ ball: [225, 40] });
  if (axis === 'turn') {
    s[rodBase(5) + R.angle] = s[rodBase(5) + R.target] = degToAngle(-30);
  }
  const queue = new InputQueue();
  const controls = new RodControls();
  const input = createInput();
  const every = 1000 / reportHz;
  // Lets the queue learn how often this mouse reports, as any movement before does.
  for (let i = 0; i < 80; i++) queue.add({ t: i * every - 5000, type: 'move', dx: 0, dy: 0 });
  queue.clear();
  const counts = Math.round(80 / MM_PER_COUNT);
  let sent = 0;
  for (let n = 1; sent < counts; n++) {
    const now = Math.min(counts, Math.round((speed * n * every) / MM_PER_COUNT));
    const move = now - sent;
    sent = now;
    if (move === 0) continue;
    queue.add({ t: n * every, type: 'move', dx: axis === 'turn' ? move : 0, dy: axis === 'slide' ? move : 0 });
  }
  let peak = 0;
  for (let i = 1; i * TICK_MS < 80 / speed + 40; i++) {
    input.fill(0);
    for (const event of queue.take(i * TICK_MS)) controls.handle(event);
    controls.sample({ team: 0, mmPerCount: MM_PER_COUNT, state: s }, input);
    step(s, input);
    peak = Math.max(peak, ballSpeed(s));
  }
  return { s, peak };
}

describe('the ball leaves at the speed of the mouse', () => {
  for (const hz of [125, 500, 1000]) {
    for (const axis of ['turn', 'slide'] as const) {
      test(`${axis}, ${hz} Hz mouse`, () => {
        for (const speed of [0.2, 0.5, 1, 2, 4]) {
          const ratio = sweep(axis, speed, hz).peak / speed;
          expect(ratio).toBeGreaterThan(0.95);
          expect(ratio).toBeLessThan(speed > 2 ? 1.08 : 1.04);
        }
      });
    }
  }

  test('the same mouse movement always ends in the same state', () => {
    expect(hashState(sweep('turn', 1.3, 1000).s)).toBe(hashState(sweep('turn', 1.3, 1000).s));
  });

  test('no mouse movement is lost or added on the way to the rod', () => {
    const { s } = sweep('turn', 0.7, 1000);
    const moved = angleToTravel(s[rodBase(5) + R.angle] * RAD_PER_UNIT) - angleToTravel(-Math.PI / 6);
    expect(moved).toBeCloseTo(80, 1);
  });

  test('foot travel and rod angle convert back and forth over several turns', () => {
    for (let a = -9; a <= 9; a += 0.01) expect(travelToAngle(angleToTravel(a))).toBeCloseTo(a, 9);
  });

  test('a ball moved by the foot travel stays in touch with a leg that leans over it', () => {
    const contact = createContact();
    const gap = (x: number, lean: number) => {
      legContact(x, 0, Math.sin(lean), Math.cos(lean), contact);
      return contact.gap;
    };
    let touch = 20;
    for (let i = 0; i < 50; i++) touch -= gap(touch, 0);
    for (let deg = 0; deg <= 28; deg++) {
      const lean = (deg * Math.PI) / 180;
      expect(gap(touch + angleToTravel(lean), lean)).toBeCloseTo(0, 6);
    }
  });
});

test('a mouse sample is played back over the time it was measured in', () => {
  const queue = new InputQueue();
  for (let i = 0; i < 5; i++) queue.add({ t: i * 8, type: 'move', dx: 8, dy: -4 });
  let x = 0;
  let y = 0;
  const steps: number[] = [];
  for (let t = 2; t <= 40; t += 2) {
    let step = 0;
    for (const event of queue.take(t)) {
      if (event.type !== 'move') continue;
      step += event.dx;
      y += event.dy;
    }
    steps.push(step);
    x += step;
  }
  for (const step of steps) expect(step).toBeCloseTo(2, 6);
  expect(x).toBeCloseTo(40, 6);
  expect(y).toBeCloseTo(-20, 6);
});

describe('a slow hand pushes the ball instead of knocking it away', () => {
  for (const hz of [125, 1000]) {
    for (const mmPerSecond of [3, 6, 10, 20]) {
      test(`${mmPerSecond} mm/s, ${hz} Hz mouse`, () => {
        const s = createState({ ball: [248.7, 0], rods: { 7: 80 } });
        const queue = new InputQueue();
        const controls = new RodControls();
        const input = createInput();
        const next = random(5);
        const mm = 0.15;
        const every = 1000 / hz;
        // A quick movement before, so that the queue knows how often this mouse reports.
        for (let i = -90; i < -10; i++) queue.add({ t: i * every, type: 'move', dx: i % 2 === 0 ? 5 : -5, dy: 0 });
        queue.clear();
        // Single counts at slightly uneven times, seen at the mouse's next report.
        const moves = new Map<number, number>();
        for (let t = 0; t < 1500; ) {
          t += (mm / mmPerSecond) * 1000 * (0.75 + next() * 0.5);
          const report = Math.ceil(t / every) * every;
          moves.set(report, (moves.get(report) ?? 0) + 1);
        }
        const waiting = [...moves];
        for (let i = 1; i * TICK_MS < 1500; i++) {
          while (waiting.length > 0 && waiting[0][0] <= i * TICK_MS) {
            const [t, dx] = waiting.shift()!;
            queue.add({ t, type: 'move', dx, dy: 0 });
          }
          input.fill(0);
          for (const event of queue.take(i * TICK_MS)) controls.handle(event);
          controls.sample({ team: 0, mmPerCount: mm, state: s }, input);
          step(s, input);
          expect(figureGap(s, 5)).toBeLessThan(0.6);
          expect(ballSpeed(s) * 1000).toBeLessThan(mmPerSecond + 15);
        }
        expect(toMm(s[S.ballX])).toBeGreaterThan(251);
      });
    }
  }
});

describe('sensitivity', () => {
  /** Speed of the ball in m/s after a hand that moves the foot at the given speed at 0.5. */
  const push = (sensitivity: number, metresPerSecond: number, hz: number) => {
    const s = createState({ ball: [254, 0] });
    const queue = new InputQueue();
    const controls = new RodControls();
    const input = createInput();
    const every = 1000 / hz;
    // The hand gets up to speed within 10 ms.
    const hand = (t: number) => metresPerSecond * (t < 10 ? (t * t) / 20 : t - 5);
    let sent = 0;
    let fastest = 0;
    for (let i = 1, n = 0; i < 960 && toMm(s[S.ballX]) < 320; i++) {
      const now = i * TICK_MS;
      for (; n * every <= now; n++) {
        const counts = Math.round(hand(n * every) / USUAL_TRAVEL);
        if (counts !== sent) queue.add({ t: 1000 + n * every, type: 'move', dx: counts - sent, dy: 0 });
        sent = counts;
      }
      input.fill(0);
      for (const event of queue.take(1000 + now)) controls.handle(withSensitivity(event, sensitivity));
      controls.sample({ team: 0, mmPerCount: USUAL_TRAVEL, state: s }, input);
      step(s, input);
      fastest = Math.max(fastest, ballSpeed(s));
    }
    return fastest;
  };

  for (const hz of [125, 1000]) {
    test(`does not change the speed of a shot, ${hz} Hz mouse`, () => {
      for (const speed of [1.5, 3, 5]) {
        const usual = push(0.5, speed, hz);
        for (const sensitivity of [0, 0.25, 0.75, 1]) {
          expect(Math.abs(push(sensitivity, speed, hz) / usual - 1)).toBeLessThan(0.05);
        }
      }
    });

    test(`changes how far a slow hand pushes, ${hz} Hz mouse`, () => {
      expect(push(0, 0.2, hz)).toBeLessThan(push(0.5, 0.2, hz) / 2);
      expect(push(1, 0.2, hz)).toBeGreaterThan(push(0.5, 0.2, hz) * 2);
    });
  }

  test('a quicker hand always gives a quicker foot', () => {
    for (const sensitivity of [0, 0.25, 0.5, 0.75, 1]) {
      let last = 0;
      for (let speed = 0.01; speed < 80; speed *= 1.01) {
        const foot = speed * travelShare(sensitivity, speed);
        expect(foot).toBeGreaterThan(last);
        last = foot;
      }
    }
  });

  test('0.5 leaves every movement as it is', () => {
    for (const speed of [0, 1, 3, 10, 50]) expect(travelShare(0.5, speed)).toBe(1);
  });
});

describe('real-world behaviour of the ball', () => {
  const launch = (x: number, y: number, vx: number, vy: number, rolling = false) => {
    const s = createState({ ball: [x, y] });
    s[S.ballVX] = toUnits(vx / STEPS);
    s[S.ballVY] = toUnits(vy / STEPS);
    if (rolling) {
      s[S.ballWY] = toUnits(vx / STEPS / BALL_R);
      s[S.ballWX] = toUnits(-vy / STEPS / BALL_R);
    }
    return s;
  };

  test('a sliding ball starts to roll and keeps five sevenths of its speed', () => {
    const s = launch(-140, 155, 4, 0);
    let ticks = 0;
    while (Math.abs(toMm(s[S.ballVX]) - BALL_R * toMm(s[S.ballWY])) > 0.01 / STEPS && ticks < 200 * STEPS) {
      step(s, createInput());
      ticks++;
    }
    expect(ticks).toBeLessThan(200 * STEPS);
    expect((toMm(s[S.ballVX]) * STEPS) / 4).toBeCloseTo(5 / 7, 1);
  });

  test('a ball bounces off a held figure and off a wall by the set share', () => {
    for (const speed of [4, 12, 25]) {
      const figure = launch(265, 0, -speed, 0);
      while (toMm(figure[S.ballVX]) < 0) step(figure, holdRod(5));
      expect((toMm(figure[S.ballVX]) * STEPS) / speed).toBeGreaterThan(FOOT_BOUNCE - 0.09);
      expect((toMm(figure[S.ballVX]) * STEPS) / speed).toBeLessThan(FOOT_BOUNCE + 0.01);
      const wall = launch(0, 310, 0, speed);
      while (toMm(wall[S.ballVY]) > 0) step(wall, createInput());
      expect((-toMm(wall[S.ballVY]) * STEPS) / speed).toBeGreaterThan(WALL_BOUNCE - 0.09);
      expect((-toMm(wall[S.ballVY]) * STEPS) / speed).toBeLessThan(WALL_BOUNCE + 0.01);
    }
  });

  test('a ball gains no energy when nobody moves', () => {
    const next = random(3);
    for (let run = 0; run < 60; run++) {
      const a = next() * 2 * Math.PI;
      const s = launch(next() * 60 - 30, next() * 500 - 250, 20 * Math.cos(a), 20 * Math.sin(a), run % 2 === 0);
      s[S.ballVZ] = toUnits(run % 3 === 0 ? 5 / STEPS : 0);
      const energy = () => {
        const spin = [S.ballWX, S.ballWY, S.ballWZ].map((i) => toMm(s[i]) * BALL_R);
        const ball = toMm(s[S.ballVX]) ** 2 + toMm(s[S.ballVY]) ** 2 + toMm(s[S.ballVZ]) ** 2;
        return ball + 2 * GRAVITY * toMm(s[S.ballZ]) + 0.4 * spin.reduce((sum, w) => sum + w * w, 0);
      };
      const held = createInput();
      for (let rod = 0; rod < 8; rod++) held[rod * 3 + 2] = 1;
      let last = energy();
      for (let i = 0; i < 200 * STEPS; i++) {
        step(s, held);
        // The raised corners are a slope, which does speed a ball up.
        if (Math.abs(toMm(s[S.ballX])) > 400) break;
        expect(energy()).toBeLessThan(last + 1e-3);
        last = energy();
      }
    }
  });

  test('a resting ball stays exactly where it is', () => {
    const s = createState({ ball: [252, 0] });
    for (let i = 0; i < 1000; i++) step(s, holdRod(5));
    expect(s[S.ballX]).toBe(toUnits(252));
    expect(s[S.ballY]).toBe(0);
  });
});
