/** The slots of the two rows in hand, 0 for the goalkeeper up to 3 for the attack. They are never the same. */
export interface Pair {
  /** Moved by the mouse. */
  readonly primary: number;
  /** Moved by the keyboard. */
  readonly secondary: number;
}

/** Both rows at once, for one key each. */
export type Presets = readonly [Pair, Pair];

export const DEFAULT_PRESETS: Presets = [
  { primary: 0, secondary: 1 },
  { primary: 3, secondary: 2 },
];

/** The pair with another row in one hand. If the other hand had it, the hands trade their rows. */
export function withRow(pair: Pair, hand: keyof Pair, slot: number): Pair {
  const other = hand === 'primary' ? 'secondary' : 'primary';
  return { ...pair, [other]: pair[other] === slot ? pair[hand] : pair[other], [hand]: slot };
}

function isPair(value: unknown): value is Pair {
  const { primary, secondary } = (value ?? {}) as Record<string, unknown>;
  const isSlot = (slot: unknown) => [0, 1, 2, 3].includes(slot as number);
  return isSlot(primary) && isSlot(secondary) && primary !== secondary;
}

/** Saved presets, with the default for each one that cannot be used. */
export function readPresets(value: unknown): Presets {
  const saved: unknown[] = Array.isArray(value) ? value : [];
  const read = (which: 0 | 1): Pair => {
    const pair = saved[which];
    return isPair(pair) ? { primary: pair.primary, secondary: pair.secondary } : DEFAULT_PRESETS[which];
  };
  return [read(0), read(1)];
}

/** As the rows are numbered on the table. */
export const describePair = ({ primary, secondary }: Pair) => `primary ${primary + 1}, secondary ${secondary + 1}`;
