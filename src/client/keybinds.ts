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

/** Every control of the game for the menu, in two columns, grouped by what it is for. */
export const KEY_GROUPS: readonly (readonly KeyGroup[])[] = [
  [
    {
      title: 'choose a row',
      keys: [
        { key: '1', does: 'hold goalkeeper row', codes: ['Digit1'] },
        { key: '2', does: 'hold defence row', codes: ['Digit2'] },
        { key: '3', does: 'hold midfield row', codes: ['Digit3'] },
        { key: '4', does: 'hold attack row', codes: ['Digit4'] },
      ],
    },
    {
      title: 'held row',
      keys: [
        { key: 'MOUSE', icon: 'mouseUpDown', does: 'up / down: move held row', codes: [] },
        { key: 'MOUSE', icon: 'mouseLeftRight', does: 'left / right: turn held row', codes: [] },
      ],
    },
  ],
  [
    {
      title: 'second held row (the one held before)',
      keys: [
        { key: 'W', does: 'move second held row up', codes: ['KeyW'] },
        { key: 'S', does: 'move second held row down', codes: ['KeyS'] },
        {
          key: 'SHIFT',
          icon: 'shift',
          does: 'slow second held row movement',
          codes: ['ShiftLeft', 'ShiftRight'],
        },
      ],
    },
    {
      title: 'ball position',
      keys: [
        { key: 'F', does: 'save this position', codes: ['KeyF'] },
        { key: 'R', does: 'return to saved position', codes: ['KeyR'] },
        { key: 'T', does: 'put ball back at the start', codes: ['KeyT'] },
      ],
    },
    {
      title: 'game',
      keys: [{ key: 'ESC', does: 'open menu / back to game', codes: ['Escape'] }],
    },
  ],
];
