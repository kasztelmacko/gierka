import type { KEY_ICONS } from './key-icons.ts';

/** Everything that has a key of the player's choice. */
export type Action =
  | 'goalkeeper'
  | 'defence'
  | 'midfield'
  | 'attack'
  | 'presetOne'
  | 'presetTwo'
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'slow'
  | 'toss'
  | 'reset'
  | 'stats'
  | 'meter';

/** The code of the key for each action. No two actions share one, apart from the meter, which needs Ctrl. */
export type Keys = Readonly<Record<Action, string>>;

export const DEFAULT_KEYS: Keys = {
  goalkeeper: 'Digit1',
  defence: 'Digit2',
  midfield: 'Digit3',
  attack: 'Digit4',
  presetOne: 'KeyQ',
  presetTwo: 'KeyE',
  up: 'KeyW',
  down: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  slow: 'ShiftLeft',
  toss: 'KeyR',
  reset: 'KeyT',
  stats: 'Tab',
  meter: 'KeyI',
};

/** The actions that take the two rows of a preset, in the order of the presets. */
export const PRESET_ACTIONS = ['presetOne', 'presetTwo'] as const;

interface OwnKey {
  readonly action: Action;
  readonly does: string;
}

/** A control that players cannot change. */
interface FixedKey {
  /** What the block says. */
  readonly key: string;
  /** Shown instead of the name, which then only screen readers get. */
  readonly icon?: keyof typeof KEY_ICONS;
  readonly does: string;
  /** The key code behind it. Mouse movement has none. */
  readonly code?: string;
}

export interface KeyGroup {
  readonly title: string;
  readonly keys: readonly (OwnKey | FixedKey)[];
}

/** Every control of the game for the menu, grouped by what it is for. */
export const KEY_GROUPS: readonly KeyGroup[] = [
  {
    title: 'choose primary (old becomes secondary)',
    keys: [
      { action: 'goalkeeper', does: 'primary: goalkeeper row' },
      { action: 'defence', does: 'primary: defence row' },
      { action: 'midfield', does: 'primary: midfield row' },
      { action: 'attack', does: 'primary: attack row' },
    ],
  },
  {
    title: 'choose both rows (see presets)',
    keys: [
      { action: 'presetOne', does: 'preset 1' },
      { action: 'presetTwo', does: 'preset 2' },
    ],
  },
  {
    title: 'primary row (mouse)',
    keys: [
      { key: 'MOUSE', icon: 'mouseUpDown', does: 'up / down: move primary row' },
      { key: 'MOUSE', icon: 'mouseLeftRight', does: 'left / right: turn primary row' },
    ],
  },
  {
    title: 'secondary row (keyboard)',
    keys: [
      { action: 'up', does: 'move secondary row up' },
      { action: 'down', does: 'move secondary row down' },
      { action: 'left', does: 'flick secondary row left' },
      { action: 'right', does: 'flick secondary row right' },
      { action: 'slow', does: 'hold: move and tilt slowly' },
    ],
  },
  {
    title: 'ball position',
    keys: [
      { action: 'toss', does: 'throw ball into the middle' },
      { action: 'reset', does: 'playing alone: put ball back' },
    ],
  },
  {
    title: 'game',
    keys: [
      { action: 'stats', does: 'hold: show goals and roles' },
      { key: 'Esc', code: 'Escape', does: 'open / close settings' },
      { action: 'meter', does: 'with Ctrl: show FPS and ping' },
    ],
  },
];

const FIXED = KEY_GROUPS.flatMap(({ keys }) => keys.flatMap((key) => ('code' in key && key.code ? [key.code] : [])));

/** Keys that every keyboard reports when they go down and when they go up, and that the browser leaves to the page. */
const USABLE =
  /^(Key[A-Z]|Digit\d|Numpad(\d|Add|Subtract|Multiply|Divide|Decimal|Enter)|Arrow(Up|Down|Left|Right)|Page(Up|Down)|Bracket(Left|Right)|ShiftLeft|Space|Tab|Enter|Backspace|Backquote|Minus|Equal|Backslash|IntlBackslash|Semicolon|Quote|Comma|Period|Slash|Insert|Delete|Home|End)$/;
/** With Ctrl, the browser keeps N, Q, T and W for itself. */
const USABLE_WITH_CTRL = /^Key[A-Z](?<![NQTW])$/;

/** Both Shift keys count as one. */
const oneShift = (code: string) => (code === 'ShiftRight' ? 'ShiftLeft' : code);

/** What a key pressed without Ctrl does, if anything. */
export function actionOf(keys: Keys, code: string): Action | undefined {
  const wanted = oneShift(code);
  return ACTIONS.find((action) => action !== 'meter' && keys[action] === wanted);
}

const ACTIONS = Object.keys(DEFAULT_KEYS) as Action[];

/** Why this action cannot have this key, or null if it can. */
export function refusal(action: Action, code: string): string | null {
  if (action === 'meter') return USABLE_WITH_CTRL.test(code) ? null : 'only letters, not N, Q, T, W';
  if (FIXED.includes(code)) return `${keyName(code)} is fixed, try another`;
  return USABLE.test(oneShift(code)) ? null : 'this key cannot be used';
}

/** Gives the action this key. An action that had it gets the old key in return, so none is left without one. */
export function rebind(keys: Keys, action: Action, code: string): Keys {
  if (refusal(action, code)) return keys;
  const holder = action === 'meter' ? undefined : actionOf(keys, code);
  return { ...keys, ...(holder && { [holder]: keys[action] }), [action]: oneShift(code) };
}

/** Saved keys, with the defaults for what is missing or cannot be used. */
export function readKeys(value: unknown): Keys {
  const saved = (value ?? {}) as Record<string, unknown>;
  return ACTIONS.reduce((keys, action) => {
    const code = saved[action];
    return typeof code === 'string' ? rebind(keys, action, code) : keys;
  }, DEFAULT_KEYS);
}

const NAMES: Readonly<Record<string, string>> = {
  ShiftLeft: 'SHIFT',
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Backspace: 'Back',
  Insert: 'Ins',
  Delete: 'Del',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  IntlBackslash: '\\ 2',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num -',
  NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /',
  NumpadDecimal: 'Num .',
  NumpadEnter: 'Num Ent',
};

const ICONS: Readonly<Record<string, keyof typeof KEY_ICONS>> = {
  ShiftLeft: 'shift',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/** What a key block says. */
export function keyName(code: string): string {
  return NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
}

/** The drawing for a key block, if it has one. */
export const keyIcon = (code: string): keyof typeof KEY_ICONS | undefined => ICONS[code];
