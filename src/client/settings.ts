import { team_1, team_2, type Team } from '../core/index.ts';
import { NAME_LENGTH } from '../net/seats.ts';
import { ACCENTS, COLOR_LIST, contrast, LOOK, mostContrast } from './palette.ts';

/** The designs of the ball. The player picks the colour of a plain ball and of the dice. */
export const BALL_LOOKS = ['checkers', 'blocks', 'dice', 'football', 'plain'] as const;
export type BallLook = (typeof BALL_LOOKS)[number];

export interface Settings {
  team: Team;
  /** What friends see in an online room. Empty for the usual "Player 1". */
  name: string;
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

export const DEFAULT_TEAM_COLORS: readonly [string, string] = mostContrast(ACCENTS, LOOK.pitch);

const KEY = 'pilkarzyk-settings';

/** Saved with the colours, to notice that the palette has changed since. */
const PALETTE_NOW = COLOR_LIST.map(({ hex }) => hex).join(' ');

/** Within 0 to 1, in the slider's steps of 0.01. */
export function readSensitivity(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;
}

const inPalette = (value: unknown) => COLOR_LIST.some(({ hex }) => hex === value);

/** Colours the ball cannot have: those of the teams, and for the dice also the one behind them. */
export function takenBallColors(look: BallLook, teams: readonly string[]): readonly string[] {
  return look === 'dice' ? [...teams, LOOK.light] : teams;
}

/** The wanted colour, or the free one that is easiest to see if it is taken or not one to pick. */
export function freeBallColor(look: BallLook, wanted: unknown, teams: readonly string[]): string {
  const behind = look === 'dice' ? LOOK.light : LOOK.pitch;
  const accents = [...ACCENTS].sort((a, b) => contrast(b, behind) - contrast(a, behind));
  const taken = takenBallColors(look, teams);
  const free = [wanted, LOOK.light, ...accents, LOOK.dark].find(
    (hex) => inPalette(hex) && !taken.includes(hex as string),
  );
  return (free as string | undefined) ?? LOOK.dark;
}

function defaults(): Settings {
  const colors: [string, string] = [...DEFAULT_TEAM_COLORS];
  return {
    team: team_1,
    name: '',
    mouseSensitivity: 0.5,
    colors,
    ball: 'checkers',
    ballColor: freeBallColor('plain', null, colors),
    diceColor: freeBallColor('dice', null, colors),
  };
}

/**
 * Reads saved settings, leaving out what this version does not know or cannot use. All colours go
 * back to the defaults if the palette has changed.
 */
export function parseSettings(text: string | null): Settings {
  const settings = defaults();
  try {
    const saved = JSON.parse(text ?? '{}') ?? {};
    if (saved.team === team_1 || saved.team === team_2) settings.team = saved.team;
    if (typeof saved.name === 'string') settings.name = saved.name.slice(0, NAME_LENGTH);
    if (Number.isFinite(saved.mouseSensitivity)) {
      settings.mouseSensitivity = readSensitivity(saved.mouseSensitivity);
    }
    if (BALL_LOOKS.includes(saved.ball)) settings.ball = saved.ball;
    if (saved.palette === PALETTE_NOW) {
      const [one, two] = Array.isArray(saved.colors) ? saved.colors : [];
      if (inPalette(one) && inPalette(two) && one !== two) settings.colors = [one, two];
      settings.ballColor = freeBallColor('plain', saved.ballColor, settings.colors);
      settings.diceColor = freeBallColor('dice', saved.diceColor, settings.colors);
    }
  } catch {
    // Broken text; the defaults stay.
  }
  return settings;
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return defaults();
  }
}

/** The text that `parseSettings` reads. */
export function writeSettings(settings: Settings): string {
  return JSON.stringify({ ...settings, palette: PALETTE_NOW });
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, writeSettings(settings));
  } catch {
    // Storage can be blocked; the settings then last until the page closes.
  }
}
