import { block, element, radio, radioGroup } from './dom.ts';
import type { KeyPicker } from './key-picker.ts';
import { PRESET_ACTIONS } from './keybinds.ts';
import { DEFAULT_PRESETS, type Pair, type Presets, withRow } from './presets.ts';
import type { RowColors } from './row-colors.ts';

const HANDS = ['primary', 'secondary'] as const;
const ROWS = ['1 goalkeeper', '2 defence', '3 midfield', '4 attack'];

/** The presets in the settings: the key of each one, and the row it puts in each hand. */
export class PresetPicker {
  private presets = DEFAULT_PRESETS;
  private readonly options: { which: 0 | 1; hand: keyof Pair; slot: number; input: HTMLInputElement }[] = [];
  private readonly names: { hand: keyof Pair; name: HTMLElement }[] = [];

  constructor(host: HTMLElement, keys: KeyPicker, private readonly choose: (presets: Presets) => void) {
    for (const which of [0, 1] as const) {
      const section = element('section');
      section.append(element('h2', '', `preset ${which + 1}`), keys.row(PRESET_ACTIONS[which], 'key for this preset'));
      for (const hand of HANDS) section.append(this.rowsFor(which, hand));
      host.append(section);
    }
    host.append(
      element('p', '', 'The mouse moves the primary row, the keyboard the secondary. With a teammate, a preset works only if you have both of its rows.'),
    );
  }

  private rowsFor(which: 0 | 1, hand: keyof Pair): HTMLElement {
    const group = radioGroup('choices', `Preset ${which + 1}, ${hand} row`);
    ROWS.forEach((title, slot) => {
      const input = radio(group, () => this.pick(which, hand, slot));
      const label = block('label', 'dark');
      label.append(input, element('span', '', title));
      group.append(label);
      this.options.push({ which, hand, slot, input });
    });
    const name = block('b', 'light', hand);
    this.names.push({ hand, name });
    const row = element('div', 'row');
    row.append(name, block('i', 'stick'), group);
    return row;
  }

  private pick(which: 0 | 1, hand: keyof Pair, slot: number): void {
    const changed = withRow(this.presets[which], hand, slot);
    this.choose(which === 0 ? [changed, this.presets[1]] : [this.presets[0], changed]);
  }

  /** The names of the hands have the colours that their rows have on the table. */
  show(presets: Presets, colors: RowColors): void {
    this.presets = presets;
    for (const { which, hand, slot, input } of this.options) input.checked = presets[which][hand] === slot;
    for (const { hand, name } of this.names) name.dataset.block = colors[HANDS.indexOf(hand)];
  }
}
