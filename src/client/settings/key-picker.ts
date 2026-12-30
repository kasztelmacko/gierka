import { block, element } from '../ui/dom.ts';
import { KEY_ICONS } from './key-icons.ts';
import {
  type Action,
  DEFAULT_KEYS,
  KEY_GROUPS,
  type KeyGroup,
  keyIcon,
  keyName,
  type Keys,
  rebind,
  refusal,
} from './keybinds.ts';

interface OwnRow {
  readonly action: Action;
  readonly does: string;
  readonly cap: HTMLElement;
}

/** The text of a block sits in a span, which moves with its front. */
function write(cap: HTMLElement, name: string, icon?: keyof typeof KEY_ICONS): void {
  const text = element('span', name.length > 3 ? 'long' : '', icon ? '' : name);
  if (icon) text.innerHTML = KEY_ICONS[icon];
  cap.title = icon ? name : '';
  cap.replaceChildren(text);
}

function line(cap: HTMLElement, does: string): HTMLElement {
  const row = element('div', 'row');
  row.append(cap, block('i', 'stick'), block('span', 'dark', does));
  return row;
}

/** The keys in the settings. A click on a light block waits for the new key of that action. */
export class KeyPicker {
  /** What to do now while it waits for a key, or null. */
  note: string | null = null;
  private keys = DEFAULT_KEYS;
  private readonly rows: OwnRow[] = [];
  private waiting: OwnRow | null = null;

  constructor(private readonly choose: (keys: Keys) => void, private readonly noted: () => void) {}

  /** Adds the controls that belong to this tab. */
  list(host: HTMLElement, tab: KeyGroup['tab']): void {
    for (const { title, hand, wide, keys } of KEY_GROUPS.filter((group) => group.tab === tab)) {
      const section = element('section', wide ? 'wide' : '');
      const heading = element('h2', '', title);
      if (hand) {
        const dot = block('i', 'stick');
        dot.dataset.hand = hand;
        heading.prepend(dot);
      }
      const rows = element('div', 'rows');
      for (const key of keys) {
        if ('action' in key) {
          rows.append(this.row(key.action, key.does));
          continue;
        }
        const cap = block('kbd', 'dark');
        write(cap, key.key, key.icon);
        rows.append(line(cap, key.does));
      }
      section.append(heading, rows);
      host.append(section);
    }
  }

  /** A line with the key of this action, to change it there. */
  row(action: Action, does: string): HTMLElement {
    const cap = block('button', 'light');
    const row: OwnRow = { action, does, cap };
    cap.classList.add('key');
    cap.addEventListener('click', () => {
      this.stop();
      this.waiting = row;
      // Some browsers do not focus a button on a click, and losing the focus ends the wait.
      cap.focus();
      this.say(action === 'meter' ? `Press a letter for "${does}".` : `Press a key for "${does}".`);
    });
    cap.addEventListener('blur', () => {
      if (this.waiting === row) this.stop();
    });
    this.rows.push(row);
    return line(cap, does);
  }

  /** A button that brings all the usual keys back. */
  resetButton(): HTMLElement {
    const reset = block('button', 'dark');
    reset.id = 'reset-keys';
    reset.append(element('span', '', 'back to the usual keys'));
    reset.addEventListener('click', () => this.choose(DEFAULT_KEYS));
    return reset;
  }

  show(keys: Keys): void {
    this.keys = keys;
    this.refresh();
  }

  /** Stops waiting for a key, and leaves the old one. */
  stop(): void {
    if (!this.waiting) return;
    this.waiting = null;
    this.say(null);
  }

  /** Takes a key press if one is waited for. Says whether it did. */
  take(event: KeyboardEvent): boolean {
    if (!this.waiting) return false;
    event.preventDefault();
    if (event.repeat) return true;
    const { action } = this.waiting;
    if (event.code === 'Escape') {
      this.stop();
      return true;
    }
    // The key that goes with Ctrl is still to come.
    if (action === 'meter' && event.code.startsWith('Control')) return true;
    const why = refusal(action, event.code);
    if (why) {
      this.say(why);
      return true;
    }
    this.stop();
    this.choose(rebind(this.keys, action, event.code));
    return true;
  }

  private say(text: string | null): void {
    this.note = text && `${text} Esc cancels.`;
    this.refresh();
    this.noted();
  }

  private refresh(): void {
    for (const row of this.rows) {
      const { action, does, cap } = row;
      const code = this.keys[action];
      const waits = row === this.waiting;
      cap.dataset.block = waits ? 'second' : 'light';
      write(cap, waits ? '?' : keyName(code), waits ? undefined : keyIcon(code));
      cap.setAttribute('aria-label', `${keyName(code)}, ${does}. Change the key`);
    }
  }
}
