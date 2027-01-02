import { describe, expect, test } from 'bun:test';
import { DEFAULT_KEYS, rebind } from '../src/client/settings/keybinds.ts';
import { DEFAULT_PRESETS, readPresets, withRow } from '../src/client/settings/presets.ts';
import { parseSettings, writeSettings } from '../src/client/settings/settings.ts';
import { I } from '../src/core/index.ts';
import { DEFENCE, MIDFIELD, PICK, ATTACK, down, move, setUp } from './controls-helpers.ts';

describe('presets', () => {
  const hands = (primary: number, secondary: number) => [
    { slot: primary, primary: true },
    { slot: secondary, primary: false },
  ];

  test('Q takes rows 1 and 2 and E rows 4 and 3, whatever was held before', () => {
    for (const first of PICK) {
      for (const second of PICK) {
        const { controls, tick } = setUp();
        tick(down(first), down(second), down('KeyQ'));
        expect(controls.held()).toEqual(hands(0, DEFENCE));
        tick(down(first), down(second), down('KeyE'));
        expect(controls.held()).toEqual(hands(ATTACK, MIDFIELD));
      }
    }
  });

  test('the mouse moves the primary row and the keyboard the secondary', () => {
    const { tick, command } = setUp();
    tick(down('KeyQ'), down('KeyS'), move(0, -20));
    expect(command(0, I.slide)).toBeLessThan(0);
    expect(command(DEFENCE, I.slide)).toBeGreaterThan(0);
    expect(command(MIDFIELD, I.slide)).toBe(0);
    expect(command(ATTACK, I.slide)).toBe(0);
  });

  test('a number key after a preset works as always', () => {
    const { controls, tick } = setUp();
    tick(down('KeyQ'), down('Digit3'));
    expect(controls.held()).toEqual(hands(MIDFIELD, 0));
  });

  test('a flick goes on if its row stays the secondary, and does not jump to another row', () => {
    const { tick, command } = setUp(0, 300);
    tick(down('KeyD'));
    tick(down('KeyE'));
    expect(command(MIDFIELD, I.spin)).toBeGreaterThan(0);
    tick(down('KeyQ'));
    expect(command(DEFENCE, I.spin)).toBe(0);
  });

  test('take the rows and the keys that the player chose', () => {
    const { controls, tick } = setUp();
    controls.setPresets([{ primary: DEFENCE, secondary: ATTACK }, { primary: MIDFIELD, secondary: 0 }]);
    controls.setKeys(rebind(DEFAULT_KEYS, 'presetTwo', 'Space'));
    tick(down('KeyQ'));
    expect(controls.held()).toEqual(hands(DEFENCE, ATTACK));
    tick(down('KeyE'));
    expect(controls.held()).toEqual(hands(DEFENCE, ATTACK));
    tick(down('Space'));
    expect(controls.held()).toEqual(hands(MIDFIELD, 0));
  });

  test('never have the same row twice', () => {
    const pair = { primary: 0, secondary: 1 };
    expect(withRow(pair, 'primary', 3)).toEqual({ primary: 3, secondary: 1 });
    expect(withRow(pair, 'primary', 1)).toEqual({ primary: 1, secondary: 0 });
    expect(withRow(pair, 'secondary', 0)).toEqual({ primary: 1, secondary: 0 });
    expect(withRow(pair, 'secondary', 1)).toEqual(pair);
  });

  test('are saved, and broken ones go back to the default', () => {
    const presets = [{ primary: 2, secondary: 0 }, { primary: 1, secondary: 3 }] as const;
    expect(parseSettings(writeSettings({ ...parseSettings(null), presets })).presets).toEqual(presets);
    expect(readPresets([{ primary: 2, secondary: 2 }, presets[1]])).toEqual([DEFAULT_PRESETS[0], presets[1]]);
    for (const broken of [null, 'red', {}, [], [{ primary: 4, secondary: 1 }], [{ primary: '1', secondary: 2 }, null]]) {
      expect(readPresets(broken)).toEqual(DEFAULT_PRESETS);
    }
  });

  test('with a teammate only the preset of the own rows works', () => {
    const { controls, tick } = setUp();
    controls.setSlots([0, 1]);
    tick(down('KeyQ'));
    expect(controls.held()).toEqual(hands(0, DEFENCE));
    tick(down('KeyE'));
    expect(controls.held()).toEqual(hands(0, DEFENCE));
    controls.setSlots([2, 3]);
    tick(down('Digit3'), down('KeyQ'));
    expect(controls.held()).toEqual(hands(MIDFIELD, ATTACK));
    tick(down('KeyE'));
    expect(controls.held()).toEqual(hands(ATTACK, MIDFIELD));
  });
});
