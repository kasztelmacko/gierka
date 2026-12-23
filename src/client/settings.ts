import type { OpponentMode, Team } from '../core/index.ts';

export interface Settings {
  scheme: string;
  team: Team;
  opponent: OpponentMode;
  situation: number;
  /** Rod rotation in degrees per mouse count. */
  sensitivity: number;
  replaySpeed: number;
  /** Fast drops shadows and extra resolution, for a higher frame rate on weak GPUs. */
  graphics: 'full' | 'fast';
  help: boolean;
}

export const SENSITIVITY_MIN = 0.02;
export const SENSITIVITY_MAX = 0.6;

const KEY = 'pilkarzyk-settings';

const DEFAULTS: Settings = {
  scheme: 'selected',
  team: 0,
  opponent: 'still',
  situation: 0,
  sensitivity: 0.18,
  replaySpeed: 0.25,
  graphics: 'full',
  help: true,
};

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage can be blocked; the settings then last until the page closes.
  }
}
