import { BALL_ARM, ballInFront, pushesBall } from '../../core/index.ts';

// Where the foot pushes the ball to when its rod turns, so that mouse distance can
// be turned into a rod angle that moves the ball by the same distance.
//
// With a fixed angle per mouse count, a foot that swings through the ball pushes it
// faster and faster as the leg leans over. Here the rod turns to match, so the ball
// keeps to mouse speed until the edge of the sole has risen to the ball's centre and
// the foot lets go of it. From there on, the rod turns at the speed it has for an
// upright leg.

/** The largest value for which the condition still holds. */
const bisect = (inside: (x: number) => boolean, lo: number, hi: number): number => {
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (inside(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
};

/** The leg lean at which the edge of the sole is as high as the ball's centre. */
const LET_GO = bisect(pushesBall, 0, Math.PI / 2);

const UPRIGHT = ballInFront(0);
const LET_GO_TRAVEL = ballInFront(LET_GO) - UPRIGHT;
/** Travel in mm for half a turn. */
export const HALF_TURN_TRAVEL = LET_GO_TRAVEL + (Math.PI - LET_GO) * BALL_ARM;

/** Travel in mm for a rod angle in radians. Grows steadily through any number of turns. */
export function angleToTravel(angle: number): number {
  const turns = Math.round(angle / (2 * Math.PI));
  const rest = angle - turns * 2 * Math.PI;
  const lean = Math.abs(rest);
  const travel =
    lean <= LET_GO ? ballInFront(lean) - UPRIGHT : LET_GO_TRAVEL + (lean - LET_GO) * BALL_ARM;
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
      : bisect((a) => ballInFront(a) - UPRIGHT <= size, 0, LET_GO);
  return turns * 2 * Math.PI + Math.sign(rest) * lean;
}
