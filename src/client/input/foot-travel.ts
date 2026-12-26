import {
  BALL_ARM,
  BALL_R,
  FOOT_EDGE,
  FOOT_HALF_THICKNESS,
  LEG_LENGTH,
  ROD_HEIGHT,
} from '../../core/index.ts';

/**
 * Where the foot pushes the ball to when its rod turns, so that mouse distance can
 * be turned into a rod angle that moves the ball by the same distance.
 *
 * With a fixed angle per mouse count, a foot that swings through the ball pushes it
 * faster and faster as the leg leans over: 20% faster than the mouse at 18 degrees.
 * Here the rod turns a little slower there, so the ball keeps to mouse speed until the
 * edge of the sole has risen to the ball's centre and the foot lets go of it. From
 * there on, the rod turns at the speed it has for an upright leg.
 */
const EDGE_ARM = LEG_LENGTH - FOOT_EDGE;
const EDGE_DEPTH = FOOT_HALF_THICKNESS - FOOT_EDGE;
const EDGE_REACH = BALL_R + FOOT_EDGE;
const FACE_REACH = BALL_R + FOOT_HALF_THICKNESS;

const bisect = (inside: (x: number) => boolean, lo: number, hi: number): number => {
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (inside(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
};

/** The leg lean at which the edge of the sole is as high as the ball's centre. */
const LET_GO = bisect(
  (a) => EDGE_ARM * Math.cos(a) - EDGE_DEPTH * Math.sin(a) > BALL_ARM,
  0,
  Math.PI / 2,
);

/** Distance from the rod to a ball resting against the front of a leg that leans over it. */
function ballInFront(lean: number): number {
  const sin = Math.sin(lean);
  const cos = Math.cos(lean);
  const onFace = (BALL_ARM * sin + FACE_REACH) / cos;
  if (onFace * sin + BALL_ARM * cos <= EDGE_ARM) return onFace;
  const below = BALL_R - (ROD_HEIGHT - EDGE_ARM * cos + EDGE_DEPTH * sin);
  return EDGE_ARM * sin + EDGE_DEPTH * cos + Math.sqrt(EDGE_REACH ** 2 - below ** 2);
}

const LET_GO_TRAVEL = ballInFront(LET_GO) - FACE_REACH;
const HALF_TURN_TRAVEL = LET_GO_TRAVEL + (Math.PI - LET_GO) * BALL_ARM;

/** Travel in mm for a rod angle in radians. Grows steadily through any number of turns. */
export function angleToTravel(angle: number): number {
  const turns = Math.round(angle / (2 * Math.PI));
  const rest = angle - turns * 2 * Math.PI;
  const lean = Math.abs(rest);
  const travel =
    lean <= LET_GO ? ballInFront(lean) - FACE_REACH : LET_GO_TRAVEL + (lean - LET_GO) * BALL_ARM;
  return turns * 2 * HALF_TURN_TRAVEL + Math.sign(rest) * travel;
}

/** The inverse of angleToTravel. */
export function travelToAngle(travel: number): number {
  const turns = Math.round(travel / (2 * HALF_TURN_TRAVEL));
  const rest = travel - turns * 2 * HALF_TURN_TRAVEL;
  const size = Math.abs(rest);
  const lean =
    size > LET_GO_TRAVEL
      ? LET_GO + (size - LET_GO_TRAVEL) / BALL_ARM
      : bisect((a) => ballInFront(a) - FACE_REACH <= size, 0, LET_GO);
  return turns * 2 * Math.PI + Math.sign(rest) * lean;
}
