import { expect, test } from 'bun:test';
import { RodControls } from '../src/client/input/rod-controls.ts';
import { rowHolds } from '../src/client/holds.ts';
import { createState, SITUATIONS, TEAM_RODS } from '../src/core/index.ts';

test('1v1 holds two rods on each side', () => {
  const controls = new RodControls();
  const state = createState(SITUATIONS[0].layout(0));
  const holds = rowHolds(0, '1v1', controls, state);
  const mine = TEAM_RODS[0].filter((rod) => holds[rod] !== 'free');
  const theirs = TEAM_RODS[1].filter((rod) => holds[rod] !== 'free');
  expect(mine).toHaveLength(2);
  expect(theirs).toHaveLength(2);
  expect(holds[TEAM_RODS[0][3]]).toBe('selected');
});

test('2v2 holds every rod', () => {
  const controls = new RodControls();
  const state = createState(SITUATIONS[0].layout(0));
  const holds = rowHolds(0, '2v2', controls, state);
  expect(holds.every((mark) => mark !== 'free')).toBe(true);
  expect(holds[TEAM_RODS[0][3]]).toBe('selected');
});
