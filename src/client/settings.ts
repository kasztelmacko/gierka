import { team_1, team_2, type Team } from '../core/index.ts';

export interface Settings {
  team: Team;
  /** How far the mouse moves for 1 cm of foot travel on the table, in cm. */
  mouseRatio: number;
  /** Counts the mouse sends per inch. A browser cannot read it, so the player enters it. */
  mouseDpi: number;
  /** Figure colour of each team: two different `TEAM_PALETTE` values. */
  colors: [string, string];
}

export const MOUSE_RATIO = { min: 0.05, max: 3, step: 0.05 };
export const MOUSE_DPI = { min: 100, max: 32000 };

const MM_PER_INCH = 25.4;

/** Foot travel in mm for one mouse count. */
export function mmPerCount({ mouseRatio, mouseDpi }: Pick<Settings, 'mouseRatio' | 'mouseDpi'>): number {
  return MM_PER_INCH / mouseDpi / mouseRatio;
}

/** The only colours a team can have. */
export const TEAM_PALETTE = [
  { name: 'Dark amaranth', hex: '#881b34' },
  { name: 'Bubblegum pink', hex: '#ef476f' },
  { name: 'Golden pollen', hex: '#ffd166' },
  { name: 'Vanilla custard', hex: '#f8e9b5' },
  { name: 'Golden sand', hex: '#e0d26e' },
  { name: 'Pale amber', hex: '#c1d375' },
  { name: 'Moss green', hex: '#83d483' },
  { name: 'Emerald', hex: '#06d6a0' },
  { name: 'Ocean blue', hex: '#118ab2' },
  { name: 'Dark teal', hex: '#073b4c' },
] as const;

/** Ocean blue against bubblegum pink. The golden colours look like the marker of the picked rod. */
export const DEFAULT_TEAM_COLORS: [string, string] = ['#118ab2', '#ef476f'];

const KEY = 'pilkarzyk-settings';

const DEFAULTS: Settings = {
  team: team_1,
  mouseRatio: 0.2,
  mouseDpi: 800,
  colors: [...DEFAULT_TEAM_COLORS],
};

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** The nearest ratio the slider can show. */
export function readMouseRatio(value: number): number {
  const { min, max, step } = MOUSE_RATIO;
  return Number((Math.round(Math.min(max, Math.max(min, value)) / step) * step).toFixed(2));
}

export function readMouseDpi(value: number): number {
  return Math.round(Math.min(MOUSE_DPI.max, Math.max(MOUSE_DPI.min, value)));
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

/** Reads saved settings, leaving out what this version does not know or cannot use. */
export function parseSettings(text: string | null): Settings {
  try {
    const saved = JSON.parse(text ?? '{}') ?? {};
    const settings: Settings = { ...DEFAULTS, colors: [...DEFAULT_TEAM_COLORS] };
    if (saved.team === team_1 || saved.team === team_2) settings.team = saved.team;
    if (isNumber(saved.mouseDpi)) settings.mouseDpi = readMouseDpi(saved.mouseDpi);
    // Earlier versions saved mm of foot travel per mouse count.
    const perCount = isNumber(saved.sensitivity) ? saved.sensitivity : saved.mouseMm;
    if (isNumber(saved.mouseRatio)) settings.mouseRatio = readMouseRatio(saved.mouseRatio);
    else if (isNumber(perCount) && perCount > 0) {
      settings.mouseRatio = readMouseRatio(MM_PER_INCH / settings.mouseDpi / perCount);
    }
    settings.colors = readColors(saved.colors);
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
