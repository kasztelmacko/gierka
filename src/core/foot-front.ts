import {
  BALL_ARM,
  BALL_R,
  FOOT_EDGE,
  FOOT_HALF_THICKNESS,
  FOOT_SHOULDER,
  LEG_LENGTH,
  ROD_HEIGHT,
  TOE_HALF_THICKNESS,
} from './constants.ts';
import { cos, sin, sqrt } from './math.ts';

const EDGE_ARM = LEG_LENGTH - FOOT_EDGE;
const EDGE_DEPTH = TOE_HALF_THICKNESS - FOOT_EDGE;
const EDGE_REACH = BALL_R + FOOT_EDGE;
/** The front face tapers to the toe, so it stands upright only once the leg leans this far. */
const TAPER = FOOT_HALF_THICKNESS - TOE_HALF_THICKNESS;
const FACE_LENGTH = sqrt(TAPER * TAPER + (FOOT_SHOULDER - FOOT_EDGE) * (FOOT_SHOULDER - FOOT_EDGE));
const FACE_SIN = TAPER / FACE_LENGTH;
const FACE_COS = (FOOT_SHOULDER - FOOT_EDGE) / FACE_LENGTH;
/** Distance from the rod axis to the centre of a ball on the face, square to the face. */
const FACE_REACH = EDGE_ARM * FACE_SIN + EDGE_DEPTH * FACE_COS + EDGE_REACH;

/** Whether the edge of the sole is below the ball's centre, so that the leg pushes the ball. */
export const pushesBall = (lean: number): boolean =>
  EDGE_ARM * cos(lean) - EDGE_DEPTH * sin(lean) > BALL_ARM;

/** Distance from the rod to a ball on the pitch that rests against the front of a leg leaning over it. */
export function ballInFront(lean: number): number {
  const s = sin(lean);
  const c = cos(lean);
  const faceSin = s * FACE_COS - c * FACE_SIN;
  const faceCos = c * FACE_COS + s * FACE_SIN;
  const onFace = (BALL_ARM * faceSin + FACE_REACH) / faceCos;
  const touchesAt = onFace * s + BALL_ARM * c - EDGE_REACH * FACE_SIN;
  if (touchesAt <= EDGE_ARM) return onFace;
  const below = BALL_R - (ROD_HEIGHT - EDGE_ARM * c + EDGE_DEPTH * s);
  return EDGE_ARM * s + EDGE_DEPTH * c + sqrt(EDGE_REACH * EDGE_REACH - below * below);
}

const STEP = 0.01;

/** How far a leg at this angle moves the ball for each radian it turns, in mm. */
export function pushPerRadian(angle: number): number {
  const c = cos(angle);
  // Where the foot has let go of the ball, turning counts as for an upright leg.
  if (c <= 0) return BALL_ARM;
  const s = sin(angle);
  if (EDGE_ARM * c - EDGE_DEPTH * Math.abs(s) <= BALL_ARM) return BALL_ARM;
  // The angle may be turns away from upright, so the lean comes from its sine, near 0 here.
  const lean = leanOf(Math.abs(s));
  return (ballInFront(lean + STEP) - ballInFront(lean)) / STEP;
}

/** The angle below 45 degrees that has this sine. */
function leanOf(s: number): number {
  const s2 = s * s;
  return s * (1 + s2 * (1 / 6 + s2 * (3 / 40 + s2 * (15 / 336 + s2 * (105 / 3456)))));
}
