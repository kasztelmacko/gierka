import { type ArenaId, isOutside, placeScore } from './arena.ts';
import {
  applyGravity, arena, ball, ballSpeed, inGoal, limitSpeed, loadBall, outOfReach, slowBall, storeBall, TOUCH,
  useArena,
} from './ball.ts';
import { LEG_PARTS, PART_COUNT, solidContact } from './collision.ts';
import {
  BALL_R, BODY_BOUNCE, FOOT_FRICTION, GOAL_PAUSE_TICKS, MAX_SCORE, PITCH_BOUNCE, ROD_COUNT, STILL_SPEED,
  STRANDED_TICKS, TABLE_FRICTION, WALL_FRICTION,
} from './constants.ts';
import {
  BAR_SHAPES, canReach, clearOverlap, contact, keepOutOfTable, safeAdvance, shapeCount, touchGround, touchShape,
} from './gaps.ts';
import {
  addTouch, findImpulses, footBounce, forgetTouches, lastHits, noteHits, rememberBall, rememberRods, touches,
  touching, undoImpulses,
} from './impulses.ts';
import type { TickInput } from './input.ts';
import { glideTime, moveRods, returnRods, storeRods } from './rods.ts';
import { clearFinishedMatch, S, type SimState, toMm, toUnits } from './state.ts';
import { stopJammedRods } from './trapped.ts';

// One step of the match. The rows move first, then the ball among them, and then the goals are counted.

/**
 * The rows that touched the ball in the last step, one bit each. The match does not depend on it,
 * so it is not part of the state.
 */
export let touchedRows = 0;

/** Whether the ball rested on or hit something below it in this tick. */
let supported = false;

/**
 * Clearing an overlap can push the ball against something else, such as a wall behind
 * it. Both must then be solved together, or the ball would be tossed between them.
 */
function resolveContacts(s: SimState, t: number): void {
  for (let n = 0; n < 4; n++) if (!resolveTouching(s, t)) return;
}

/** Resolves everything the ball touches at time t at once. Returns whether an overlap was cleared. */
function resolveTouching(s: SimState, t: number): boolean {
  forgetTouches();
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    if (!canReach(rod, 0)) continue;
    for (let shape = 0; shape < shapeCount(rod); shape++) {
      touchShape(rod, shape, t);
      if (contact.gap < TOUCH) {
        touchedRows |= 1 << rod;
        const leg = shape >= BAR_SHAPES && (shape - BAR_SHAPES) % PART_COUNT < LEG_PARTS;
        addTouch(rod, FOOT_FRICTION, leg ? footBounce(contact.ny) : BODY_BOUNCE);
      }
    }
  }
  for (const solid of arena.solids) {
    solidContact(solid, ball.x, ball.y, ball.z, contact);
    if (contact.gap < TOUCH) addTouch(-1, WALL_FRICTION, solid.bounce);
  }
  touchGround();
  if (contact.gap < TOUCH) addTouch(-1, TABLE_FRICTION, PITCH_BOUNCE);
  if (touching === 0) return false;

  let closing = false;
  for (let i = 0; i < touching; i++) closing ||= touches[i].closing > 0;
  if (closing) {
    rememberBall();
    // Each retry stops at least one more motion, and at most two rods can hold the ball.
    for (let attempt = 0; attempt < 5; attempt++) {
      rememberRods();
      findImpulses(t);
      if (attempt === 4 || !stopJammedRods(s, t)) break;
      undoImpulses(t);
    }
    limitSpeed();
    noteHits();
    for (let i = 0; i < touching; i++) {
      const c = touches[i];
      if (c.rod < 0 && c.nz > 0.9 && c.normal > 0) supported = true;
    }
  }
  // Clears the rounding overlap of the sweep. It moves the ball without giving it speed.
  const { x, y, z } = ball;
  for (let i = 0; i < touching; i++) clearOverlap(touches[i]);
  return ball.x !== x || ball.y !== y || ball.z !== z;
}

function moveBall(s: SimState): void {
  loadBall(s);
  placeScore(arena, s[S.score_team_1], s[S.score_team_2]);
  supported = false;
  applyGravity();

  let t = 0;
  // The last pass, at t = 1, only resolves contacts.
  for (;;) {
    resolveContacts(s, t);
    if (t === 1) break;
    const advance = safeAdvance(t);
    ball.x += ball.vx * advance;
    ball.y += ball.vy * advance;
    ball.z += ball.vz * advance;
    // Land on 1 exactly instead of leaving a rounding remainder.
    t = advance === 1 - t ? 1 : t + advance;
  }
  keepOutOfTable();
  slowBall(supported);
  limitSpeed();

  const still = touching > 0 && ballSpeed() < STILL_SPEED;
  if (s[S.goalTimer] === 0) s[S.stranded] = still && outOfReach() ? s[S.stranded] + 1 : 0;
  storeRods(s);
  storeBall(s);
}

/** Puts the ball back on its spot, at rest. The game then throws it in, see toss.ts. */
function returnBall(s: SimState): void {
  s[S.ballX] = s[S.spotX];
  s[S.ballY] = s[S.spotY];
  s[S.ballZ] = toUnits(BALL_R);
  s[S.ballVX] = s[S.ballVY] = s[S.ballVZ] = 0;
  s[S.ballWX] = s[S.ballWY] = s[S.ballWZ] = 0;
  s[S.stranded] = 0;
  clearFinishedMatch(s);
}

/** Counts goals, notices a ball that is out of play, and brings it back after the pause. */
function updateGoal(s: SimState): void {
  if (s[S.goalTimer] > 0) {
    s[S.goalTimer]--;
    if (s[S.goalTimer] === 0) returnBall(s);
    return;
  }
  const x = toMm(s[S.ballX]);
  if (isOutside(arena, x, toMm(s[S.ballY])) || s[S.stranded] >= STRANDED_TICKS) {
    // Out of play: no goal, the ball just comes back to its spot, and the rows to the middle.
    s[S.stranded] = 1;
    s[S.goalTimer] = GOAL_PAUSE_TICKS;
    return;
  }
  if (!inGoal()) return;
  const score = x > 0 ? S.score_team_1 : S.score_team_2;
  if (s[score] < MAX_SCORE) s[score]++;
  s[S.stranded] = 1;
  s[S.goalTimer] = GOAL_PAUSE_TICKS;
}

/** Advances the state by one tick, in place. The arena stays the same for a whole match. */
export function step(s: SimState, input: TickInput, arenaId: ArenaId = 'standard'): void {
  useArena(arenaId);
  s[S.tick]++;
  touchedRows = 0;
  lastHits.row = lastHits.wall = lastHits.post = lastHits.ground = 0;
  const gliding = glideTime(s);
  if (gliding !== null) returnRods(s, gliding);
  else moveRods(s, input);
  moveBall(s);
  updateGoal(s);
}
