import { RODS, S, type SimState, type Team, TEAM_RODS, toMm } from '../core/index.ts';
import type { RodControls } from './input/rod-controls.ts';

export type MatchMode = '1v1' | '2v2';
export type HoldMark = 'selected' | 'held' | 'free';

/** Which rods count as held. In 1v1 each side holds two, in 2v2 every rod is held. */
export function rowHolds(
  team: Team,
  match: MatchMode,
  controls: RodControls,
  state: SimState,
): HoldMark[] {
  const marks: HoldMark[] = Array.from({ length: 8 }, () => 'free');
  const mine = controls.held();
  if (match === '2v2') {
    for (const rod of TEAM_RODS[team]) marks[rod] = 'held';
    for (const rod of TEAM_RODS[team === 0 ? 1 : 0]) marks[rod] = 'held';
  } else {
    for (const hold of mine) {
      marks[TEAM_RODS[team][hold.slot]] = hold.selected ? 'selected' : 'held';
    }
    for (const rod of enemyHeld(team, state)) marks[rod] = 'held';
    return marks;
  }
  for (const hold of mine) {
    if (hold.selected) marks[TEAM_RODS[team][hold.slot]] = 'selected';
  }
  return marks;
}

/** Practice stand-in until the other side is a real player: the two enemy rods nearest the ball. */
function enemyHeld(team: Team, state: SimState): number[] {
  const ballX = toMm(state[S.ballX]);
  return [...TEAM_RODS[team === 0 ? 1 : 0]]
    .sort((a, b) => Math.abs(RODS[a].x - ballX) - Math.abs(RODS[b].x - ballX) || a - b)
    .slice(0, 2);
}
