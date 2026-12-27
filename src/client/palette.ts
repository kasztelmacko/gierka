/**
 * The ten colours of the game, and the only place to change them. Everything on screen has one of
 * them or a mix of two. Write them as #rrggbb. The words on the left are only ids in the code and
 * in saved settings, so leave them as they are; players see the names.
 */
const COLORS = {
  amaranth: { hex: '#881b34', name: 'Dark amaranth' },
  pink: { hex: '#ef476f', name: 'Bubblegum pink' },
  pollen: { hex: '#ffd166', name: 'Golden pollen' },
  vanilla: { hex: '#f8e9b5', name: 'Vanilla custard' },
  sand: { hex: '#e0d26e', name: 'Golden sand' },
  amber: { hex: '#c1d375', name: 'Pale amber' },
  moss: { hex: '#83d483', name: 'Moss green' },
  emerald: { hex: '#06d6a0', name: 'Emerald' },
  ocean: { hex: '#118ab2', name: 'Ocean blue' },
  teal: { hex: '#073b4c', name: 'Dark teal' },
};

export type ColorId = keyof typeof COLORS;

/** The colours in the order the menu shows them. */
export const COLOR_LIST = (Object.keys(COLORS) as ColorId[]).map((id) => ({ id, ...COLORS[id] }));

/** The value of each colour by its id. */
export const PALETTE = Object.fromEntries(COLOR_LIST.map(({ id, hex }) => [id, hex])) as Record<
  ColorId,
  string
>;

/** The colour that far on the way from one to the other, 0 to 1. */
export function mix(from: string, to: string, share: number): string {
  const channel = (at: number) => {
    const a = Number.parseInt(from.slice(at, at + 2), 16);
    const b = Number.parseInt(to.slice(at, at + 2), 16);
    return Math.round(a + (b - a) * share)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

const { pink, pollen, vanilla, amber, moss, emerald, teal } = PALETTE;

/** The main colours of the table and the menu. */
const light = vanilla;
const second = amber;
const dark = teal;

/** What each part is painted with. The pitch is muted so that the figures stand out. */
export const LOOK = {
  light,
  second,
  dark,
  /** Text on dark blocks. */
  text: '#ffffff',
  room: dark,
  frame: light,
  pitch: mix(dark, moss, 0.58),
  pitchTile: mix(dark, moss, 0.65),
  pitchCorner: mix(dark, moss, 0.78),
  lines: light,
  goal: dark,
  bar: mix(light, dark, 0.25),
  bumper: dark,
  scoreUnused: mix(light, dark, 0.6),
  picked: pollen,
  previous: emerald,
  enemyHeld: pink,
  notHeld: mix(dark, light, 0.55),
};
