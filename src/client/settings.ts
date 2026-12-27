import { team_1, team_2, type Team } from '../core/index.ts';
import { PALETTE } from './palette.ts';

/** The designs of the ball. The player picks the colour of a plain ball and of the dice. */
export const BALL_LOOKS = ['checkers', 'blocks', 'dice', 'football', 'plain'] as const;
export type BallLook = (typeof BALL_LOOKS)[number];

export interface Settings {
  team: Team;
  /** From 0, slow and precise, to 1, fast. */
  mouseSensitivity: number;
  /** Figure colour of each team: two different `TEAM_PALETTE` values. */
  colors: [string, string];
  ball: BallLook;
  /** Colour of a plain ball: a `TEAM_PALETTE` value that no team has. */
  ballColor: string;
  /** Colour of the blocks on a dice ball, by the same rule. */
  diceColor: string;
}

/** The only colours a team can have. */
export const TEAM_PALETTE = [
  { name: 'Dark amaranth', hex: PALETTE.amaranth },
  { name: 'Bubblegum pink', hex: PALETTE.pink },
  { name: 'Golden pollen', hex: PALETTE.pollen },
  { name: 'Vanilla custard', hex: PALETTE.vanilla },
  { name: 'Golden sand', hex: PALETTE.sand },
  { name: 'Pale amber', hex: PALETTE.amber },
  { name: 'Moss green', hex: PALETTE.moss },
  { name: 'Emerald', hex: PALETTE.emerald },
  { name: 'Ocean blue', hex: PALETTE.ocean },
  { name: 'Dark teal', hex: PALETTE.teal },
] as const;

/** Ocean blue against bubblegum pink. The golden colours look like the marker of the picked rod. */
export const DEFAULT_TEAM_COLORS: [string, string] = [PALETTE.ocean, PALETTE.pink];

const KEY = 'pilkarzyk-settings';

const DEFAULTS: Settings = {
  team: team_1,
  mouseSensitivity: 0.5,
  colors: [...DEFAULT_TEAM_COLORS],
  ball: 'checkers',
  ballColor: PALETTE.vanilla,
  diceColor: PALETTE.amaranth,
};

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** Within 0 to 1, in the slider's steps of 0.01. */
export function readSensitivity(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;
}

function paletteColor(value: unknown): string | null {
  return TEAM_PALETTE.find(({ hex }) => hex === value)?.hex ?? null;
}

/** Colours outside the palette, which earlier versions allowed, become the default. */
function readColors(saved: unknown): [string, string] {
  if (!Array.isArray(saved)) return [...DEFAULT_TEAM_COLORS];
  const colors: [string, string] = [
    paletteColor(saved[0]) ?? DEFAULT_TEAM_COLORS[0],
    paletteColor(saved[1]) ?? DEFAULT_TEAM_COLORS[1],
  ];
  return colors[0] === colors[1] ? [...DEFAULT_TEAM_COLORS] : colors;
}

/** Colours the ball cannot have: those of the teams, and for the dice also the one behind them. */
export function takenBallColors(look: BallLook, teams: readonly string[]): readonly string[] {
  return look === 'dice' ? [...teams, PALETTE.vanilla] : teams;
}

/** The wanted colour, or the first free one if it is taken. */
export function freeBallColor(look: BallLook, wanted: string, teams: readonly string[]): string {
  const others =
    look === 'dice'
      ? [PALETTE.amaranth, PALETTE.teal, PALETTE.ocean]
      : [PALETTE.vanilla, PALETTE.pollen, PALETTE.amber];
  const taken = takenBallColors(look, teams);
  return [wanted, ...others].find((hex) => !taken.includes(hex))!;
}

/** Reads saved settings, leaving out what this version does not know or cannot use. */
export function parseSettings(text: string | null): Settings {
  try {
    const saved = JSON.parse(text ?? '{}') ?? {};
    const settings: Settings = { ...DEFAULTS, colors: [...DEFAULT_TEAM_COLORS] };
    if (saved.team === team_1 || saved.team === team_2) settings.team = saved.team;
    if (isNumber(saved.mouseSensitivity)) {
      settings.mouseSensitivity = readSensitivity(saved.mouseSensitivity);
    }
    settings.colors = readColors(saved.colors);
    if (BALL_LOOKS.includes(saved.ball)) settings.ball = saved.ball;
    settings.ballColor = freeBallColor(
      'plain',
      paletteColor(saved.ballColor) ?? DEFAULTS.ballColor,
      settings.colors,
    );
    settings.diceColor = freeBallColor(
      'dice',
      paletteColor(saved.diceColor) ?? DEFAULTS.diceColor,
      settings.colors,
    );
    return settings;
  } catch {
    return { ...DEFAULTS, colors: [...DEFAULT_TEAM_COLORS] };
  }
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return { ...DEFAULTS, colors: [...DEFAULT_TEAM_COLORS] };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage can be blocked; the settings then last until the page closes.
  }
}
