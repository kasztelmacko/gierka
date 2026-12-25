import { expect, test } from 'bun:test';
import {
  METRES_PER_INCH,
  mmPerCount,
  MouseVelocity,
  mouseVelocityVector,
} from '../src/client/input/mouse-velocity.ts';
import { parseSettings } from '../src/client/settings.ts';

test('the same hand movement gives the same velocity at two DPI values', () => {
  const slow = mouseVelocityVector({ x: 8, y: 0 }, 800, 0.01, METRES_PER_INCH);
  const fast = mouseVelocityVector({ x: 16, y: 0 }, 1600, 0.01, METRES_PER_INCH);
  expect(slow.x).toBeCloseTo(fast.x, 10);
  expect(slow.x).toBeCloseTo((8 / 800 / 0.01) * METRES_PER_INCH, 10);
});

test('a missing DPI or time step gives no velocity', () => {
  expect(mouseVelocityVector({ x: 10, y: 4 }, 0, 0.01)).toEqual({ x: 0, y: 0 });
  expect(mouseVelocityVector({ x: 10, y: 4 }, 800, 0)).toEqual({ x: 0, y: 0 });
});

test('the first sample waits for a time step instead of inventing one', () => {
  const mouse = new MouseVelocity();
  mouse.sample({ x: 8, y: 0 }, 16, 800);
  expect(mouse.speed(16)).toBe(0);
  mouse.sample({ x: 8, y: 0 }, 24, 800);
  expect(mouse.speed(24)).toBeGreaterThan(0);
});

test('smoothing pulls a polling spike toward the recent speed', () => {
  const mouse = new MouseVelocity();
  mouse.sample({ x: 8, y: 0 }, 8, 800);
  mouse.sample({ x: 8, y: 0 }, 16, 800);
  mouse.sample({ x: 8, y: 0 }, 24, 800);
  const steady = mouse.speed(24);
  mouse.sample({ x: 4, y: 0 }, 24.05, 800);
  mouse.sample({ x: 4, y: 0 }, 24.2, 800);
  const spiked = mouse.speed(24.2);
  const rawSpike = mouseVelocityVector({ x: 8, y: 0 }, 800, 0.0002, METRES_PER_INCH).x;
  expect(spiked).toBeGreaterThan(steady);
  expect(spiked).toBeLessThan(rawSpike);
});

test('a higher DPI uses fewer millimetres per count for the same hand travel', () => {
  expect(mmPerCount(0.25, 800, 800)).toBeCloseTo(0.25, 10);
  expect(mmPerCount(0.25, 1600, 800)).toBeCloseTo(0.125, 10);
});

test('saved mouse DPI is kept inside the usable range', () => {
  expect(parseSettings(JSON.stringify({ mouseDpi: 1600 })).mouseDpi).toBe(1600);
  expect(parseSettings(JSON.stringify({ mouseDpi: 10 })).mouseDpi).toBe(100);
  expect(parseSettings(null).mouseDpi).toBe(800);
});
