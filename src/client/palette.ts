/**
 * The colours of the game, and the only place to change their values. Everything on screen has one
 * of them or a mix of two. Write them as #rrggbb.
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

/**
 * The colours that players can pick for the teams and the ball, in the order of the menu. Take out
 * or add any, as long as four are left; the table keeps its own. After a change here or of a value
 * above, players get the default colours again.
 */
const PLAYER_COLORS: (keyof typeof COLORS)[] = [
  'amaranth',
  'pink',
  'pollen',
  'vanilla',
  'sand',
  'amber',
  'moss',
  'emerald',
  'ocean',
  'teal',
];

export const COLOR_LIST = PLAYER_COLORS.map((id) => COLORS[id]);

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

/** Lightness and two colour axes, in which equal distances look equally different (OKLab). */
function perceived(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b);
  const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
  const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [
    0.2105 * l + 0.7936 * m - 0.0041 * s,
    1.978 * l - 2.4286 * m + 0.4506 * s,
    0.0259 * l + 0.7828 * m - 0.8087 * s,
  ];
}

export function contrast(one: string, other: string): number {
  const to = perceived(other);
  return Math.hypot(...perceived(one).map((v, i) => v - to[i]));
}

/** The main colours of the table and the menu. */
const light = COLORS.vanilla.hex;
const second = COLORS.amber.hex;
const dark = COLORS.teal.hex;
const grass = COLORS.moss.hex;

/** What players can pick, but for the two main colours. */
export const ACCENTS = COLOR_LIST.map(({ hex }) => hex).filter((hex) => hex !== light && hex !== dark);

/** What each part is painted with. The pitch is muted so that the figures stand out. */
export const LOOK = {
  light,
  second,
  dark,
  /** The button that leaves the lobby. */
  leave: COLORS.amaranth.hex,
  /** Text on dark blocks. */
  text: '#ffffff',
  room: dark,
  frame: light,
  pitch: mix(dark, grass, 0.58),
  pitchTile: mix(dark, grass, 0.65),
  pitchCorner: mix(dark, grass, 0.78),
  lines: light,
  /** The rim of a ball behind the wall, which is as light as the frame. */
  hiddenBall: COLORS.amaranth.hex,
  goal: dark,
  plate: dark,
  bar: mix(light, dark, 0.25),
  bumper: dark,
  scoreUnused: mix(light, dark, 0.6),
  notHeld: mix(dark, light, 0.55),
};

/**
 * The colours that players can pick for the two rows in their hands, the default ones first. They are
 * brighter than the colours above and unlike all of them, so that no row looks like a team.
 */
export const ROW_COLORS = [
  { hex: '#ff7a00', name: 'Neon orange' },
  { hex: '#00ccff', name: 'Neon cyan' },
  { hex: '#a8ff00', name: 'Neon lime' },
  { hex: '#2f5bff', name: 'Neon blue' },
  { hex: '#9b4dff', name: 'Neon violet' },
  { hex: '#ff3df2', name: 'Neon magenta' },
];

/** The number of every row the other team holds. Which one is the primary row stays their secret. */
export const ENEMY_ROW = COLORS.pink.hex;

/** The two accents that differ most from each other and from the pitch. */
export function mostContrast(accents: readonly string[], pitch: string): [string, string] {
  let best: [string, string] = [accents[0], accents[1]];
  let most = -1;
  accents.forEach((one, i) => {
    for (const other of accents.slice(i + 1)) {
      const least = Math.min(contrast(one, other), contrast(one, pitch), contrast(other, pitch));
      if (least > most) [best, most] = [[one, other], least];
    }
  });
  return best;
}
