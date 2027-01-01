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
  // Far from the other keys, so that nobody hits them by accident.
  toss: 'KeyO',
  reset: 'KeyP',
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
  /** The tab of the keybinds it is in. */
  readonly tab: 'rows' | 'presets' | 'other';
  /** The row that these controls move. */
  readonly hand?: 'primary' | 'secondary';
  /** Takes the whole width, with its keys side by side. */
  readonly wide?: true;
  readonly title: string;
  readonly keys: readonly (OwnKey | FixedKey)[];
}

/** Every control of the game for the menu, grouped by what it is for. */
export const KEY_GROUPS: readonly KeyGroup[] = [
  {
    tab: 'rows',
    title: 'choose the primary row (the old one becomes secondary)',
    wide: true,
    keys: [
      { action: 'goalkeeper', does: 'goalkeeper' },
      { action: 'defence', does: 'defence' },
      { action: 'midfield', does: 'midfield' },
      { action: 'attack', does: 'attack' },
    ],
  },
  {
    tab: 'rows',
    title: 'primary row (mouse)',
    hand: 'primary',
    keys: [
      { key: 'MOUSE', icon: 'mouseUpDown', does: 'up / down: move' },
      { key: 'MOUSE', icon: 'mouseLeftRight', does: 'left / right: turn' },
    ],
  },
  {
    tab: 'rows',
    title: 'secondary row (keyboard)',
    hand: 'secondary',
    keys: [
      { action: 'up', does: 'move up' },
      { action: 'down', does: 'move down' },
      { action: 'left', does: 'flick left' },
      { action: 'right', does: 'flick right' },
      { action: 'slow', does: 'hold: slow move and tilt' },
    ],
  },
  {
    // preset-picker.ts draws these, together with the rows of each preset.
    tab: 'presets',
    title: 'presets',
    keys: [
      { action: 'presetOne', does: 'preset 1' },
      { action: 'presetTwo', does: 'preset 2' },
    ],
  },
  {
    tab: 'other',
    title: 'ball',
    keys: [
      { action: 'toss', does: 'throw into the middle' },
      { action: 'reset', does: 'playing alone: put it back' },
    ],
  },
  {
    tab: 'other',
    title: 'game',
    keys: [
      { action: 'stats', does: 'hold: show goals and roles' },
      { key: 'Esc', code: 'Escape', does: 'open / close settings' },
      { action: 'meter', does: 'with Ctrl: show FPS and ping' },
    ],
  },
];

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
  if (action === 'meter') return USABLE_WITH_CTRL.test(code) ? null : 'Only letters work here, but not N, Q, T and W.';
  return USABLE.test(oneShift(code)) ? null : 'That key cannot be used, try another.';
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

/** Goes up when a usual key moves, so that `moveOldKeys` runs once for keys that were saved before. */
export const KEYS_VERSION = 2;

/** The usual keys of version 1 that have moved since. */
const MOVED: Partial<Keys> = { toss: 'KeyR', reset: 'KeyT' };

/** Moves saved keys of version 1 to the usual ones of today, apart from those that the player has changed. */
export function moveOldKeys(value: unknown): unknown {
  const saved = { ...(value as Record<string, unknown> | null | undefined) };
  for (const [action, old] of Object.entries(MOVED) as [Action, string][]) {
    const now = DEFAULT_KEYS[action];
    const taken = ACTIONS.some((other) => other !== 'meter' && saved[other] === now);
    if (saved[action] === old && !taken) saved[action] = now;
  }
  return saved;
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
