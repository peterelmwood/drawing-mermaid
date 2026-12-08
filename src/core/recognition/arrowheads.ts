import {
  boundsOf,
  center,
  distance,
  distanceToPath,
  pathLength,
  simplify,
  turnAngle,
  type Vec,
} from '../geometry';
import { remembered } from './memo';
import {
  HEAD_RADIUS_PX,
  HEAD_RADIUS_RATIO,
  HEAD_TURN_DEGREES,
  SEPARATE_HEAD_CENTER_PX,
  SEPARATE_HEAD_MAX_LENGTH_PX,
  SEPARATE_HEAD_MAX_LENGTH_RATIO,
  SEPARATE_HEAD_TOUCH_PX,
  SIMPLIFY_TOLERANCE_PX,
} from './thresholds';

/** A line stroke with any arrowheads drawn in the same stroke separated from it. */
export interface Shaft {
  /** The line itself, reduced to its corners, from where it was begun to where it ended. */
  readonly path: readonly Vec[];
  readonly headAtStart: boolean;
  readonly headAtEnd: boolean;
}

/** Whether the corner at `index` turns sharply enough to be the tip of an arrowhead. */
function isSharp(corners: readonly Vec[], index: number): boolean {
  return turnAngle(corners[index - 1]!, corners[index]!, corners[index + 1]!) > HEAD_TURN_DEGREES;
}

/** Whether every corner in `[from, to]` lies within `radius` of the corner at `tip`. */
function staysNear(
  corners: readonly Vec[],
  tip: number,
  from: number,
  to: number,
  radius: number,
): boolean {
  for (let i = from; i <= to; i++) {
    if (distance(corners[i]!, corners[tip]!) > radius) {
      return false;
    }
  }
  return true;
}

/** How far an arrowhead may reach from the tip of a line of the given length. */
function headRadius(lineLength: number): number {
  return Math.min(HEAD_RADIUS_PX, HEAD_RADIUS_RATIO * lineLength);
}

/**
 * Splits a stroke into its line and any arrowheads drawn without lifting (research R4). An
 * arrowhead is what follows a sharp turn and then stays close to it: the turn is the tip.
 * The answer for a stroke's points is remembered, as every pass asks for it again.
 */
export const findShaft: (points: readonly Vec[]) => Shaft = remembered(splitShaft);

function splitShaft(points: readonly Vec[]): Shaft {
  const corners = simplify(points, SIMPLIFY_TOLERANCE_PX);
  const lastIndex = corners.length - 1;

  // The first sharp turn after which the stroke never strays far is the tip at the end.
  let end = lastIndex;
  for (let i = 1; i < lastIndex; i++) {
    const radius = headRadius(pathLength(corners.slice(0, i + 1)));
    if (isSharp(corners, i) && staysNear(corners, i, i + 1, lastIndex, radius)) {
      end = i;
      break;
    }
  }
  // The last sharp turn before which the stroke never strayed far is the tip at the start.
  let start = 0;
  for (let i = end - 1; i >= 1; i--) {
    const radius = headRadius(pathLength(corners.slice(i, end + 1)));
    if (isSharp(corners, i) && staysNear(corners, i, 0, i - 1, radius)) {
      start = i;
      break;
    }
  }
  return {
    path: corners.slice(start, end + 1),
    headAtStart: start > 0,
    headAtEnd: end < lastIndex,
  };
}

/** A stroke that may be an arrowhead drawn on its own, with what is asked of it measured once. */
export interface LooseHead {
  readonly points: readonly Vec[];
  readonly length: number;
  readonly middle: Vec;
}

export function measureHead(points: readonly Vec[]): LooseHead {
  return { points, length: pathLength(points), middle: center(boundsOf(points)) };
}

/**
 * Whether a stroke is an arrowhead drawn on its own for the given end of a line: short, close
 * to the end, and touching it.
 */
export function isSeparateHead(head: LooseHead, tip: Vec, lineLength: number): boolean {
  const longest = Math.min(
    SEPARATE_HEAD_MAX_LENGTH_PX,
    SEPARATE_HEAD_MAX_LENGTH_RATIO * lineLength,
  );
  return (
    head.length <= longest &&
    distance(head.middle, tip) <= SEPARATE_HEAD_CENTER_PX &&
    distanceToPath(tip, head.points) <= SEPARATE_HEAD_TOUCH_PX
  );
}
