import { CONFIG } from '../config.ts';
import { ARENA_IDS, type ArenaId } from '../core/index.ts';
import { ACCENTS, COLOR_LIST, contrast, LOOK, mostContrast, VIVID } from './palette.ts';

// How a table looks and what counts as a goal, as players may choose it. A room has one look for everyone in it.

/** The designs of the ball. The player picks the colour of a plain ball and of the dice. */
export const BALL_LOOKS = ['checkers', 'blocks', 'dice', 'football', 'plain'] as const;
export type BallLook = (typeof BALL_LOOKS)[number];

export interface TableLook {
  /** Figure colour of each team: two different ones of TEAM_COLORS. */
  colors: [string, string];
  ball: BallLook;
  /** Colour of a plain ball: a palette colour that no team has. */
  ballColor: string;
  /** Colour of the blocks on a dice ball, by the same rule. */
  diceColor: string;
  arena: ArenaId;
  /** Whether a goal by a row that spins all the way around is a foul. */
  spinFoul: boolean;
  /** A row that has the ball for this many seconds loses it. With 0 it may keep it. */
  rowLimit: number;
}

export const DEFAULT_TEAM_COLORS: readonly [string, string] = mostContrast(VIVID, LOOK.pitch);

/** Teams cannot have the two main colours, which the table and the menu are made of. */
export const TEAM_COLORS = COLOR_LIST.filter(({ hex }) => ACCENTS.includes(hex));

const forTeams = (value: unknown) => TEAM_COLORS.some(({ hex }) => hex === value);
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

/** Whole seconds from 0 to the longest time. */
const readLimit = (value: unknown): number =>
  Number.isFinite(value)
    ? Math.round(Math.min(CONFIG.rowLimit.longest, Math.max(0, value as number)))
    : CONFIG.rowLimit.seconds;

/** The look in anything that was saved or sent. What is missing or not allowed gets its default. */
export function readLook(from: unknown): TableLook {
  const { colors: wanted, ball, ballColor, diceColor, arena, spinFoul, rowLimit } = (from ?? {}) as Record<string, unknown>;
  const [one, two] = Array.isArray(wanted) ? wanted : [];
  const colors: [string, string] =
    forTeams(one) && forTeams(two) && one !== two ? [one, two] : [...DEFAULT_TEAM_COLORS];
  return {
    colors,
    ball: BALL_LOOKS.find((look) => look === ball) ?? 'checkers',
    ballColor: freeBallColor('plain', ballColor, colors),
    diceColor: freeBallColor('dice', diceColor, colors),
    arena: ARENA_IDS.find((id) => id === arena) ?? 'standard',
    spinFoul: spinFoul === true,
    rowLimit: readLimit(rowLimit),
  };
}

/** The colour of a ball in that design. The other designs do not use it. */
export const colorOfBall = (ball: BallLook, look: TableLook): string =>
  ball === 'dice' ? look.diceColor : look.ballColor;
