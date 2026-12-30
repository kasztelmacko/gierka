import { block, element, radioGroup, swatch } from '../ui/dom.ts';
import { ROW_COLORS } from '../../net/palette.ts';

/** The colours of the primary row, which the mouse moves, and of the secondary row, which the keyboard moves. */
export type RowColors = readonly [primary: string, secondary: string];

export const DEFAULT_ROW_COLORS: RowColors = [ROW_COLORS[0].hex, ROW_COLORS[1].hex];

/** Two different row colours, or the defaults. */
export function readRowColors(value: unknown): RowColors {
  const [one, two] = Array.isArray(value) ? value : [];
  const known = (wanted: unknown) => ROW_COLORS.some(({ hex }) => hex === wanted);
  return known(one) && known(two) && one !== two ? [one, two] : DEFAULT_ROW_COLORS;
}

/** The choice of the two row colours in the settings. */
export class RowColorPicker {
  private colors = DEFAULT_ROW_COLORS;
  private readonly swatches: { which: 0 | 1; hex: string; input: HTMLInputElement }[] = [];

  constructor(host: HTMLElement, choose: (colors: RowColors) => void) {
    for (const [which, name] of [[0, 'Primary'], [1, 'Secondary']] as const) {
      const group = radioGroup('swatches', `${name} row color`);
      for (const color of ROW_COLORS) {
        const { hex } = color;
        const input = swatch(group, color, () => choose(which === 0 ? [hex, this.colors[1]] : [this.colors[0], hex]));
        this.swatches.push({ which, hex, input });
      }
      const row = element('div', 'row');
      row.append(block('b', 'light', name), block('i', 'stick'), group);
      host.append(row);
    }
  }

  /** The colour of one row is off for the other. */
  show(colors: RowColors): void {
    this.colors = colors;
    for (const { which, hex, input } of this.swatches) {
      input.checked = hex === colors[which];
      input.disabled = !input.checked && colors.includes(hex);
    }
  }
}
