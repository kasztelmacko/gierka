import type { KEY_ICONS } from './key-icons.ts';

export interface KeyGroup {
  readonly title: string;
  readonly keys: readonly {
    /** What the key block says. */
    readonly key: string;
    /** Shown instead of the name, which then only screen readers get. */
    readonly icon?: keyof typeof KEY_ICONS;
    readonly does: string;
    /** Key codes behind it. Mouse movement has none. */
    readonly codes: readonly string[];
  }[];
}

/** Every control of the game for the menu, grouped by what it is for. */
export const KEY_GROUPS: readonly KeyGroup[] = [
  {
    title: 'choose a row',
    keys: [
      { key: '1', does: 'hold goalkeeper row', codes: ['Digit1'] },
      { key: '2', does: 'hold defence row', codes: ['Digit2'] },
      { key: '3', does: 'hold midfield row', codes: ['Digit3'] },
      { key: '4', does: 'hold attack row', codes: ['Digit4'] },
      { key: 'Q', does: 'mouse on row 1, keys on 2', codes: ['KeyQ'] },
      { key: 'E', does: 'mouse on row 4, keys on 3', codes: ['KeyE'] },
    ],
  },
  {
    title: 'held row',
    keys: [
      { key: 'MOUSE', icon: 'mouseUpDown', does: 'up / down: move held row', codes: [] },
      { key: 'MOUSE', icon: 'mouseLeftRight', does: 'left / right: turn held row', codes: [] },
    ],
  },
  {
    title: 'second held row (the one held before)',
    keys: [
      { key: 'W', does: 'move second held row up', codes: ['KeyW'] },
      { key: 'S', does: 'move second held row down', codes: ['KeyS'] },
      { key: 'A', does: 'flick second held row left', codes: ['KeyA'] },
      { key: 'D', does: 'flick second held row right', codes: ['KeyD'] },
      {
        key: 'SHIFT',
        icon: 'shift',
        does: 'hold: move and tilt slowly',
        codes: ['ShiftLeft', 'ShiftRight'],
      },
    ],
  },
  {
    title: 'ball position',
    keys: [
      { key: 'R', does: 'throw ball into the middle', codes: ['KeyR'] },
      { key: 'T', does: 'playing alone: put ball back', codes: ['KeyT'] },
    ],
  },
  {
    title: 'game',
    keys: [
      { key: 'Tab', does: 'hold: show goals and roles', codes: ['Tab'] },
      { key: 'Esc', does: 'open / close settings', codes: ['Escape'] },
      { key: 'I', does: 'with Ctrl: show FPS and ping', codes: ['KeyI'] },
    ],
  },
];
