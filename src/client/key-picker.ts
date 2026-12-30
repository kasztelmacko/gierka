import { block, element } from './dom.ts';
import { KEY_ICONS } from './key-icons.ts';
import { type Action, DEFAULT_KEYS, KEY_GROUPS, keyIcon, keyName, type Keys, rebind, refusal } from './keybinds.ts';

interface OwnRow {
  readonly action: Action;
  does: string;
  readonly cap: HTMLElement;
  readonly label: HTMLElement;
}

/** The text of a block sits in a span, which moves with its front. */
function write(cap: HTMLElement, name: string, icon?: keyof typeof KEY_ICONS): void {
  const text = element('span', name.length > 3 ? 'long' : '', icon ? '' : name);
  if (icon) text.innerHTML = KEY_ICONS[icon];
  cap.title = icon ? name : '';
  cap.replaceChildren(text);
}

function line(cap: HTMLElement, label: HTMLElement): HTMLElement {
  const row = element('div', 'row');
  row.append(cap, block('i', 'stick'), label);
  return row;
}

/**
 * The list of all controls in the settings, and the keys that other tabs show too. A click on a light block
 * waits for the new key of that action.
 */
export class KeyPicker {
  private keys = DEFAULT_KEYS;
  private readonly rows: OwnRow[] = [];
  private waiting: OwnRow | null = null;
  private shown = false;

  constructor(host: HTMLElement, private readonly choose: (keys: Keys) => void) {
    host.append(element('p', '', 'Click a light key to change it. The dark ones are fixed.'));
    for (const { title, keys } of KEY_GROUPS) {
      const section = element('section');
      section.append(element('h2', '', title));
      for (const key of keys) {
        if ('action' in key) {
          section.append(this.row(key.action, key.does));
          continue;
        }
        const cap = block('kbd', 'dark');
        write(cap, key.key, key.icon);
        section.append(line(cap, block('span', 'dark', key.does)));
      }
      host.append(section);
    }
    const reset = block('button', 'dark');
    reset.id = 'reset-keys';
    reset.append(element('span', '', 'back to the usual keys'));
    reset.addEventListener('click', () => this.choose(DEFAULT_KEYS));
    host.append(reset);
  }

  /** A new line with the key of this action, to change it there. */
  row(action: Action, does: string): HTMLElement {
    const cap = block('button', 'light');
    const label = block('span', 'dark', does);
    const row: OwnRow = { action, does, cap, label };
    cap.classList.add('key');
    label.setAttribute('aria-live', 'polite');
    cap.addEventListener('click', () => {
      this.stop();
      this.waiting = row;
      // Some browsers do not focus a button on a click, and losing the focus ends the wait.
      cap.focus();
      this.refresh();
    });
    cap.addEventListener('blur', () => {
      if (this.waiting === row) this.stop();
    });
    this.rows.push(row);
    return line(cap, label);
  }

  /** Changes what the list says about this action. */
  describe(action: Action, does: string): void {
    const row = this.rows.find((other) => other.action === action)!;
    if (row.does === does) return;
    row.does = does;
    this.refresh();
  }

  show(keys: Keys): void {
    if (keys === this.keys && this.shown) return;
    this.shown = true;
    this.keys = keys;
    this.refresh();
  }

  /** Stops waiting for a key, and leaves the old one. */
  stop(): void {
    if (!this.waiting) return;
    this.waiting = null;
    this.refresh();
  }

  /** Takes a key press if one is waited for. Says whether it did. */
  take(event: KeyboardEvent): boolean {
    if (!this.waiting) return false;
    event.preventDefault();
    if (event.repeat) return true;
    const { action, label } = this.waiting;
    if (event.code === 'Escape') {
      this.stop();
      return true;
    }
    // The key that goes with Ctrl is still to come.
    if (action === 'meter' && event.code.startsWith('Control')) return true;
    const why = refusal(action, event.code);
    if (why) {
      label.textContent = why;
      return true;
    }
    this.waiting = null;
    this.choose(rebind(this.keys, action, event.code));
    return true;
  }

  private refresh(): void {
    for (const row of this.rows) {
      const { action, does, cap, label } = row;
      const code = this.keys[action];
      const waits = row === this.waiting;
      cap.dataset.block = waits ? 'second' : 'light';
      write(cap, waits ? '?' : keyName(code), waits ? undefined : keyIcon(code));
      cap.setAttribute('aria-label', `${keyName(code)}, ${does}. Change the key`);
      const ask = action === 'meter' ? 'press a letter, Esc cancels' : 'press a key, Esc cancels';
      label.textContent = waits ? ask : does;
    }
  }
}
