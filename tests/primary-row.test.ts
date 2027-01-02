import { describe, expect, test } from 'bun:test';
import { angleToTravel } from '../src/client/input/foot-travel.ts';
import { I, R, RAD_PER_UNIT, S, SLIDE_MAX, toMm } from '../src/core/index.ts';
import { DEFENCE, MIDFIELD, ATTACK, SLIDE_MM, ARRIVED, down, up, move, setUp } from './controls-helpers.ts';

describe('primary rod', () => {
  test('starts on attack, with midfield as the secondary rod', () => {
    const { controls } = setUp();
    expect(controls.held()).toEqual([
      { slot: ATTACK, primary: true },
      { slot: MIDFIELD, primary: false },
    ]);
  });

  test('the mouse moves only the rod picked last, whichever it is', () => {
    const { tick, run, command } = setUp();
    for (const [code, slot] of [['Digit2', DEFENCE], ['Digit4', ATTACK], ['Digit1', 0]] as const) {
      run(ARRIVED, up(code));
      tick(down(code), move(50, -20));
      for (let other = 0; other < 4; other++) {
        expect(Math.sign(command(other, I.slide))).toBe(other === slot ? -1 : 0);
        expect(Math.sign(command(other, I.spin))).toBe(other === slot ? 1 : 0);
      }
      tick(move(0, 40));
      expect(command(slot, I.slide)).toBeGreaterThan(0);
    }
  });

  test('the same mouse count moves the ball the same distance up and sideways', () => {
    const slide = setUp();
    const turn = setUp();
    const slideBefore = toMm(slide.rod(ATTACK, R.y));
    const turnBefore = turn.rod(ATTACK, R.angle);
    slide.tick(move(0, -1));
    turn.tick(move(1, 0));
    slide.run(ARRIVED);
    turn.run(ARRIVED);
    const slideMm = Math.abs(toMm(slide.rod(ATTACK, R.y)) - slideBefore);
    const travel = (angle: number) => angleToTravel(angle * RAD_PER_UNIT);
    const ballMm = Math.abs(travel(turn.rod(ATTACK, R.angle)) - travel(turnBefore));
    expect(slideMm).toBeCloseTo(SLIDE_MM, 3);
    expect(ballMm).toBeCloseTo(slideMm, 2);
  });

  test('a small mouse move slides the rod a small distance', () => {
    const { tick, run, rod } = setUp();
    const before = toMm(rod(ATTACK, R.y));
    tick(move(0, -1));
    run(ARRIVED);
    expect(before - toMm(rod(ATTACK, R.y))).toBeCloseTo(SLIDE_MM, 3);
    expect(SLIDE_MM).toBeLessThan(SLIDE_MAX);
  });

  test('a fast mouse move keeps sliding until the rod has covered that distance', () => {
    const { tick, run, rod } = setUp();
    const before = toMm(rod(ATTACK, R.y));
    tick(move(0, -20));
    expect(before - toMm(rod(ATTACK, R.y))).toBeLessThan(20 * SLIDE_MM);
    run(ARRIVED);
    expect(before - toMm(rod(ATTACK, R.y))).toBeCloseTo(20 * SLIDE_MM, 3);
  });

  test('pressing the key of the picked rod again moves nothing', () => {
    const { controls, s, run, tick } = setUp();
    run(20, move(-30));
    run(ARRIVED);
    const before = s.slice(S.rods);
    const held = controls.held();
    tick(down('Digit4'), up('Digit4'));
    run(30);
    expect(controls.held()).toEqual(held);
    expect(s.slice(S.rods)).toEqual(before);
  });

  test('turns and slides the same way from the player’s side for both teams', () => {
    for (const team of [0, 1] as const) {
      const { run, rod } = setUp(team);
      run(20, move(20, -8));
      expect(Math.sign(rod(ATTACK, R.angle))).toBe(team === 0 ? 1 : -1);
      expect(Math.sign(rod(ATTACK, R.y))).toBe(team === 0 ? -1 : 1);
    }
  });
});

describe('changing the pick', () => {
  test('the rod that was primary holds its place and takes no more of the mouse', () => {
    const { tick, run, command, rod } = setUp();
    run(20, move(-20, -8));
    run(ARRIVED);
    const angle = rod(ATTACK, R.angle);
    const y = rod(ATTACK, R.y);
    expect(angle).toBeLessThan(0);
    tick(down('Digit3'));
    for (let i = 0; i < 240; i++) {
      tick(move(3, -2));
      expect(command(ATTACK, I.spin)).toBe(0);
      expect(command(ATTACK, I.slide)).toBe(0);
      expect(rod(ATTACK, R.angle)).toBe(angle);
      expect(rod(ATTACK, R.y)).toBe(y);
    }
    expect(rod(MIDFIELD, R.angle)).toBeGreaterThan(0);
  });

  test('in mid-flick the rod that was primary ends where the mouse had put it, without turning back', () => {
    const switched = setUp();
    const stayed = setUp();
    for (const { run } of [switched, stayed]) run(3, move(100));
    switched.tick(down('Digit3'));
    stayed.tick();
    for (let i = 0; i < 120; i++) {
      switched.tick(move(-10));
      stayed.tick();
      expect(switched.rod(ATTACK, R.angle)).toBe(stayed.rod(ATTACK, R.angle));
    }
  });

  test('movement within one tick is split at the pick', () => {
    const { tick, run, command } = setUp();
    tick(move(40, -8), down('Digit3'), move(-10, 8));
    expect(command(ATTACK, I.spin)).toBeGreaterThan(0);
    expect(command(ATTACK, I.slide)).toBeLessThan(0);
    expect(command(MIDFIELD, I.spin)).toBeLessThan(0);
    expect(command(MIDFIELD, I.slide)).toBeGreaterThan(0);
    run(ARRIVED);
    expect(command(ATTACK, I.spin)).toBe(0);
    expect(command(MIDFIELD, I.spin)).toBe(0);
  });

  test('a rod that is no longer primary or secondary keeps its angle', () => {
    const { tick, run, rod } = setUp();
    run(20, move(-20));
    run(ARRIVED);
    const tilted = rod(ATTACK, R.angle);
    tick(down('Digit2'));
    run(240);
    expect(rod(ATTACK, R.angle)).toBe(tilted);
    expect(rod(MIDFIELD, R.angle)).not.toBe(tilted);
  });
});
