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
    title: 'choose primary (old becomes secondary)',
    keys: [
      { key: '1', does: 'primary: goalkeeper row', codes: ['Digit1'] },
      { key: '2', does: 'primary: defence row', codes: ['Digit2'] },
      { key: '3', does: 'primary: midfield row', codes: ['Digit3'] },
      { key: '4', does: 'primary: attack row', codes: ['Digit4'] },
    ],
  },
  {
    title: 'choose both rows',
    keys: [
      { key: 'Q', does: 'primary 1, secondary 2', codes: ['KeyQ'] },
      { key: 'E', does: 'primary 4, secondary 3', codes: ['KeyE'] },
    ],
  },
  {
    title: 'primary row (mouse)',
    keys: [
      { key: 'MOUSE', icon: 'mouseUpDown', does: 'up / down: move primary row', codes: [] },
      { key: 'MOUSE', icon: 'mouseLeftRight', does: 'left / right: turn primary row', codes: [] },
    ],
  },
  {
    title: 'secondary row (keyboard)',
    keys: [
      { key: 'W', does: 'move secondary row up', codes: ['KeyW'] },
      { key: 'S', does: 'move secondary row down', codes: ['KeyS'] },
      { key: 'A', does: 'flick secondary row left', codes: ['KeyA'] },
      { key: 'D', does: 'flick secondary row right', codes: ['KeyD'] },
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
