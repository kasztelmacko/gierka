/**
 * The colours of the game, which this file is the only place to change. Everything on screen has one
 * of them or a mix of two. Write them as #rrggbb. These are the ones the table is made of.
 */
const COLORS = {
  amaranth: { hex: '#881b34', name: 'Dark amaranth' },
  pink: { hex: '#ef476f', name: 'Bubblegum pink' },
  vanilla: { hex: '#f8e9b5', name: 'Vanilla custard' },
  amber: { hex: '#c1d375', name: 'Pale amber' },
  moss: { hex: '#83d483', name: 'Moss green' },
  teal: { hex: '#073b4c', name: 'Dark teal' },
};

/**
 * The colours that players can pick for the teams, and for the ball too: a deep, a strong and a light
 * shade of each, which the menu shows in a column, and at the end black, grey and white. They are kept
 * far from each other and from the pitches. After a change here, players get the default colours again.
 */
const BODY_COLORS = [
  { hex: '#6b1b1c', name: 'Dark cherry' },
  { hex: '#c61f29', name: 'Signal red' },
  { hex: '#f66881', name: 'Coral' },
  { hex: '#794822', name: 'Chestnut' },
  { hex: '#da5717', name: 'Burnt orange' },
  { hex: '#e9c0b1', name: 'Peach' },
  { hex: '#a6981b', name: 'Olive gold' },
  { hex: '#ddca27', name: 'Sunflower' },
  { hex: '#f9e46a', name: 'Light yellow' },
  { hex: '#0a5f38', name: 'Bottle green' },
  { hex: '#1fb339', name: 'Grass green' },
  { hex: '#a5c476', name: 'Pistachio' },
  { hex: '#1b5159', name: 'Deep teal' },
  { hex: '#1d9db2', name: 'Lagoon' },
  { hex: '#bbe7f0', name: 'Ice blue' },
  { hex: '#012091', name: 'Royal navy' },
  { hex: '#236ead', name: 'Denim blue' },
  { hex: '#80a2f6', name: 'Sky blue' },
  { hex: '#4a1468', name: 'Aubergine' },
  { hex: '#853aab', name: 'Purple' },
  { hex: '#c5b9ee', name: 'Lavender' },
  { hex: '#8f2c5c', name: 'Raspberry' },
  { hex: '#d547a2', name: 'Hot pink' },
  { hex: '#f997e2', name: 'Candy pink' },
  { hex: '#1b1714', name: 'Black' },
  { hex: '#5d6468', name: 'Slate grey' },
  { hex: '#f7f8ff', name: 'White' },
];

/** All that a ball can have: the colours of the teams and the two main ones. */
export const COLOR_LIST = [...BODY_COLORS, COLORS.vanilla, COLORS.teal];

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

/** The colour for text on something of that colour: the dark one or white. */
export const inkOn = (hex: string): string => (contrast(hex, MENU.ink) > contrast(hex, '#ffffff') ? MENU.ink : '#ffffff');

/** What the menu, the cards on the pitch and the texts are drawn with, to go with the comic arenas. */
export const MENU = {
  light: '#fff3d6',
  second: '#ffcf4a',
  /** Panels, and what is behind light text. */
  dark: '#2c2b60',
  text: '#ffffff',
  /** Lines around everything, and text on something light. */
  ink: '#1b1838',
  /** The usual button. */
  button: '#4d5bbd',
  /** The button that leaves. */
  leave: '#e8504c',
  stick: '#c3cbea',
  /** The tick of someone who is ready. */
  ready: '#5fce6e',
  /** Someone who is away. */
  away: '#8d93b8',
};

/** The main colours of the table. */
const light = COLORS.vanilla.hex;
const second = COLORS.amber.hex;
const dark = COLORS.teal.hex;
const grass = COLORS.moss.hex;

/** What players can pick, but for the two main colours. */
export const ACCENTS = COLOR_LIST.map(({ hex }) => hex).filter((hex) => hex !== light && hex !== dark);

/** Those that a new player's teams get two of: none of black, grey and white. */
export const VIVID = BODY_COLORS.slice(0, -3).map(({ hex }) => hex);

/** What each part is painted with. The pitch is muted so that the figures stand out. */
export const LOOK = {
  light,
  second,
  dark,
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
 * brighter than the colours above and unlike them, so that no row looks like a team. Only neon yellow
 * is rather close to the light yellow of a team.
 */
export const ROW_COLORS = [
  { hex: '#ff8f12', name: 'Neon orange' },
  { hex: '#07d1e6', name: 'Neon cyan' },
  { hex: '#ffff0a', name: 'Neon yellow' },
  { hex: '#26fd08', name: 'Neon green' },
  { hex: '#0afabb', name: 'Neon mint' },
  { hex: '#182ffe', name: 'Neon blue' },
  { hex: '#885dfe', name: 'Neon violet' },
  { hex: '#ec06fd', name: 'Neon magenta' },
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
