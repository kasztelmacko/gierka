/** The ten colours of the game. Everything on screen has one of them or a mix of two. */
export const PALETTE = {
  amaranth: '#881b34',
  pink: '#ef476f',
  pollen: '#ffd166',
  vanilla: '#f8e9b5',
  sand: '#e0d26e',
  amber: '#c1d375',
  moss: '#83d483',
  emerald: '#06d6a0',
  ocean: '#118ab2',
  teal: '#073b4c',
} as const;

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

const { pink, pollen, vanilla, moss, emerald, teal, amaranth } = PALETTE;

/** What the parts of the table are painted with. The pitch is muted so that the figures stand out. */
export const LOOK = {
  room: teal,
  frame: vanilla,
  pitch: mix(teal, moss, 0.58),
  pitchTile: mix(teal, moss, 0.65),
  pitchCorner: mix(teal, moss, 0.78),
  lines: vanilla,
  goal: teal,
  bar: mix(vanilla, teal, 0.25),
  bumper: teal,
  ball: vanilla,
  ballMark: amaranth,
  scoreUnused: mix(vanilla, teal, 0.6),
  picked: pollen,
  previous: emerald,
  enemyHeld: pink,
  notHeld: mix(teal, vanilla, 0.55),
} as const;
