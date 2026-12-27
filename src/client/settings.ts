import { team_1, team_2, type Team } from '../core/index.ts';
import { COLOR_LIST, LOOK, PALETTE } from './palette.ts';

/** The designs of the ball. The player picks the colour of a plain ball and of the dice. */
export const BALL_LOOKS = ['checkers', 'blocks', 'dice', 'football', 'plain'] as const;
export type BallLook = (typeof BALL_LOOKS)[number];

export interface Settings {
  team: Team;
  /** From 0, slow and precise, to 1, fast. */
  mouseSensitivity: number;
  /** Figure colour of each team: two different palette colours. */
  colors: [string, string];
  ball: BallLook;
  /** Colour of a plain ball: a palette colour that no team has. */
  ballColor: string;
  /** Colour of the blocks on a dice ball, by the same rule. */
  diceColor: string;
}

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

/** Colours are saved by id, to survive a change of the palette. Earlier versions saved the value. */
function paletteColor(saved: unknown): string | null {
  return COLOR_LIST.find(({ id, hex }) => saved === id || saved === hex)?.hex ?? null;
}

const colorId = (value: string) => COLOR_LIST.find(({ hex }) => hex === value)?.id;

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
  return look === 'dice' ? [...teams, LOOK.light] : teams;
}

/** The wanted colour, or the first free one if it is taken. */
export function freeBallColor(look: BallLook, wanted: string, teams: readonly string[]): string {
  const others =
    look === 'dice'
      ? [PALETTE.amaranth, PALETTE.teal, PALETTE.ocean]
      : [PALETTE.vanilla, PALETTE.pollen, PALETTE.amber];
  const taken = takenBallColors(look, teams);
  return [wanted, ...others, ...COLOR_LIST.map(({ hex }) => hex)].find((hex) => !taken.includes(hex))!;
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

/** The text that `parseSettings` reads. */
export function writeSettings(settings: Settings): string {
  return JSON.stringify({
    ...settings,
    colors: settings.colors.map(colorId),
    ballColor: colorId(settings.ballColor),
    diceColor: colorId(settings.diceColor),
  });
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, writeSettings(settings));
  } catch {
    // Storage can be blocked; the settings then last until the page closes.
  }
}
