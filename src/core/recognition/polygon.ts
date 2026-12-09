import {
  boundsOf,
  center,
  distance,
  distanceToSegment,
  resample,
  simplify,
  turnAngle,
  type Vec,
} from '../geometry';
import { remembered } from './memo';
import {
  POLYGON_CORNER_TOLERANCE_PX,
  POLYGON_CORNER_TOLERANCE_RATIO,
  POLYGON_MERGE_PX,
  POLYGON_MERGE_RATIO,
  POLYGON_MIN_CORNER_TURN_DEGREES,
  POLYGON_MIN_SIDE_CROSSING,
  POLYGON_OVERSHOOT_TAIL,
  POLYGON_REFIT_MARGIN,
  POLYGON_SAMPLES,
  ROUNDNESS_MIDDLE_FROM,
  ROUNDNESS_MIDDLE_TO,
  ROUNDNESS_MIN_POINTS,
  STRAIGHT_MAX_RESIDUAL,
  STRAIGHT_MAX_ROUNDNESS,
  STRAIGHT_MAX_NEXT_SIDE_ROUNDNESS,
  STRAIGHT_MAX_SIDE_ROUNDNESS,
  STRAIGHT_MIN_SIDE_RATIO,
} from './thresholds';

/**
 * A closed outline read as a polygon (research R12): where its corners are, and how well
 * straight sides between them explain it. The exponent fit cannot tell a polygon from a round
 * shape; this reading can.
 */
export interface PolygonReading {
  /** The corners, in the order the outline goes through them. */
  readonly corners: readonly Vec[];
  /**
   * How much the sides bow, as a share of the outline's mean radius: for each side, how much
   * further out the outline is in the middle of the side than near its ends, averaged over
   * the sides by their length. About zero for straight sides however the hand wobbles.
   */
  readonly roundness: number;
  /** The most that one side bows outwards, as a share of that side's length. Never negative. */
  readonly sideRoundness: number;
  /**
   * The same for the side that bows most after that one. A hand lets one side of a polygon
   * bow; the round corners of a rounded rectangle are four sides that bow, and a circle is
   * nothing else. Never negative.
   */
  readonly nextSideRoundness: number;
  /** The mean distance of the outline from the corner polygon, as a share of its mean radius. */
  readonly residual: number;
  /** The shortest side as a share of the mean side. */
  readonly sideRatio: number;
  /** Whether the outline turns the same way at every corner. */
  readonly sameTurn: boolean;
  /** The smallest turn at a corner, in degrees. */
  readonly smallestTurn: number;
}

/** A reading for an outline that has no polygon in it. Nothing accepts it as straight-sided. */
function noPolygon(corners: readonly Vec[]): PolygonReading {
  return {
    corners,
    roundness: Infinity,
    sideRoundness: Infinity,
    nextSideRoundness: Infinity,
    residual: Infinity,
    sideRatio: 0,
    sameTurn: false,
    smallestTurn: 0,
  };
}

/**
 * The outline without what was drawn past its start: it ends at the point of its last part
 * that is nearest to where it began.
 */
function withoutOvershoot(outline: readonly Vec[]): readonly Vec[] {
  const start = outline[0]!;
  let cut = 0;
  let nearest = Infinity;
  for (let i = Math.floor(outline.length * (1 - POLYGON_OVERSHOOT_TAIL)); i < outline.length; i++) {
    const gap = distance(outline[i]!, start);
    if (gap < nearest) {
      nearest = gap;
      cut = i;
    }
  }
  return outline.slice(0, cut + 1);
}

/** Twice the signed area of the triangle `a`, `b`, `c`: its sign says which way `c` lies. */
function cross(a: Vec, b: Vec, c: Vec): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/**
 * Makes one corner of the first two neighbours that are nearer to each other than `merge`,
 * half way between them. Says whether there were two such corners.
 */
function mergeTwoCorners(corners: Vec[], merge: number): boolean {
  for (let i = 0; i < corners.length; i++) {
    const next = (i + 1) % corners.length;
    const a = corners[i]!;
    const b = corners[next]!;
    if (distance(a, b) < merge) {
      corners[i] = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      corners.splice(next, 1);
      return true;
    }
  }
  return false;
}

/**
 * Takes out the corner at which the outline turns least, when it turns by less there than it
 * does at a corner. Says whether there was such a corner.
 */
function dropFlattestCorner(corners: Vec[]): boolean {
  const count = corners.length;
  let flattest = -1;
  let flattestTurn = POLYGON_MIN_CORNER_TURN_DEGREES;
  for (let i = 0; i < count; i++) {
    const turn = turnAngle(
      corners[(i + count - 1) % count]!,
      corners[i]!,
      corners[(i + 1) % count]!,
    );
    // Stryker disable next-line EqualityOperator: differs only when two turns are exactly equal
    if (turn < flattestTurn) {
      flattestTurn = turn;
      flattest = i;
    }
  }
  if (flattest === -1) {
    return false;
  }
  corners.splice(flattest, 1);
  return true;
}

/**
 * The corners of a loop of evenly spaced points. The loop is simplified starting from the
 * point farthest from its middle, which is at a corner when there are corners at all. Then
 * corners nearer to each other than `merge` become one, and a corner at which the outline
 * hardly turns is taken out, the flattest first, until nothing changes or two corners are
 * left.
 */
function findCorners(loop: readonly Vec[], tolerance: number, merge: number): Vec[] {
  const middle = center(boundsOf(loop));
  let start = 0;
  let farthest = 0;
  loop.forEach((point, index) => {
    const reach = distance(point, middle);
    // Stryker disable next-line EqualityOperator: of points equally far out either will do; only where the list of corners begins differs
    if (reach > farthest) {
      farthest = reach;
      start = index;
    }
  });
  const around = [...loop.slice(start), ...loop.slice(0, start), loop[start]!];
  // Stryker disable next-line MethodExpression: left in, the corner repeated at the end is merged with the first; the same corners, listed from the second
  const corners = simplify(around, tolerance).slice(0, -1);
  while (corners.length > 2 && (mergeTwoCorners(corners, merge) || dropFlattestCorner(corners))) {
    // Again, until there is nothing to merge and nothing to take out.
  }
  return corners;
}

/** Where a point belongs on a polygon: its nearest side, how far off, and how far along. */
interface Placement {
  /** The index of the corner the side starts at. */
  readonly side: number;
  readonly offset: number;
  /** From 0 at the side's first corner to 1 at its second. */
  readonly along: number;
}

function place(point: Vec, corners: readonly Vec[]): Placement {
  let side = 0;
  let offset = Infinity;
  for (let i = 0; i < corners.length; i++) {
    const candidate = distanceToSegment(point, corners[i]!, corners[(i + 1) % corners.length]!);
    // Stryker disable next-line EqualityOperator: a point exactly as near to two sides is at the corner between them, at the end of either
    if (candidate < offset) {
      offset = candidate;
      side = i;
    }
  }
  const a = corners[side]!;
  const b = corners[(side + 1) % corners.length]!;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const along = ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  return { side, offset, along };
}

interface Line {
  readonly through: Vec;
  readonly direction: Vec;
}

/** The straight line that best follows the points, or `null` for fewer than three of them. */
function lineThrough(points: readonly Vec[]): Line | null {
  if (points.length < 3) {
    return null;
  }
  let meanX = 0;
  let meanY = 0;
  for (const point of points) {
    meanX += point.x / points.length;
    meanY += point.y / points.length;
  }
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (const point of points) {
    const dx = point.x - meanX;
    const dy = point.y - meanY;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  return { through: { x: meanX, y: meanY }, direction: { x: Math.cos(angle), y: Math.sin(angle) } };
}

/** Where two lines cross, or `null` when they are too nearly parallel to say. */
function crossing(first: Line, second: Line): Vec | null {
  const sine = first.direction.x * second.direction.y - first.direction.y * second.direction.x;
  // Stryker disable next-line EqualityOperator: differs only for a sine of exactly the limit
  if (Math.abs(sine) < POLYGON_MIN_SIDE_CROSSING) {
    return null;
  }
  const t =
    ((second.through.x - first.through.x) * second.direction.y -
      (second.through.y - first.through.y) * second.direction.x) /
    sine;
  return {
    x: first.through.x + first.direction.x * t,
    y: first.through.y + first.direction.y * t,
  };
}

/**
 * The corners moved to where the sides meet: each side is fitted as a straight line through
 * the points of its own stretch, away from its corners. A corner found by simplifying sits on
 * the outline, which a hand rounds off; where the two sides would meet is the corner meant.
 * A corner stays where it was when its sides cannot be fitted or meet further than `reach`
 * from it.
 */
function refitCorners(loop: readonly Vec[], corners: readonly Vec[], reach: number): Vec[] {
  const stretches: Vec[][] = corners.map(() => []);
  for (const point of loop) {
    const { side, along } = place(point, corners);
    // Stryker disable next-line EqualityOperator: differs only for a point exactly at the margin
    if (along > POLYGON_REFIT_MARGIN && along < 1 - POLYGON_REFIT_MARGIN) {
      stretches[side]!.push(point);
    }
  }
  const lines = stretches.map(lineThrough);
  return corners.map((corner, index) => {
    const before = lines[(index + corners.length - 1) % corners.length] ?? null;
    const after = lines[index] ?? null;
    if (before === null || after === null) {
      return corner;
    }
    const meeting = crossing(before, after);
    // Stryker disable next-line EqualityOperator: differs only for a meeting exactly `reach` away
    return meeting !== null && distance(meeting, corner) <= reach ? meeting : corner;
  });
}

function read(outline: readonly Vec[]): PolygonReading {
  if (outline.length < 3) {
    return noPolygon([]);
  }
  const once = withoutOvershoot(outline);
  const loop = resample([...once, once[0]!], POLYGON_SAMPLES + 1).slice(0, -1);
  const box = boundsOf(loop);
  const shorter = Math.min(box.width, box.height);
  const tolerance = Math.max(POLYGON_CORNER_TOLERANCE_PX, POLYGON_CORNER_TOLERANCE_RATIO * shorter);
  const merge = Math.max(POLYGON_MERGE_PX, POLYGON_MERGE_RATIO * shorter);

  const found = findCorners(loop, tolerance, merge);
  if (found.length < 3) {
    return noPolygon(found);
  }
  const corners = refitCorners(loop, found, merge);
  const count = corners.length;

  const lengths: number[] = [];
  let perimeter = 0;
  let smallestTurn = Infinity;
  let clockwise = 0;
  let centerX = 0;
  let centerY = 0;
  corners.forEach((corner, index) => {
    const before = corners[(index + count - 1) % count]!;
    const after = corners[(index + 1) % count]!;
    smallestTurn = Math.min(smallestTurn, turnAngle(before, corner, after));
    // Stryker disable next-line EqualityOperator: counting the corners that turn the other way gives the same answer (all or none), and no corner is left that does not turn
    if (cross(before, corner, after) > 0) {
      clockwise++;
    }
    const length = distance(corner, after);
    lengths.push(length);
    perimeter += length;
    centerX += corner.x / count;
    centerY += corner.y / count;
  });
  const inside = { x: centerX, y: centerY };
  const middle = center(box);

  // For each side: how far outside the polygon the outline runs in the middle of the side, and
  // how far near its ends. A hand that wobbles does both alike; an arc does the first only.
  const middleSum = new Array<number>(count).fill(0);
  const middleCount = new Array<number>(count).fill(0);
  const endsSum = new Array<number>(count).fill(0);
  const endsCount = new Array<number>(count).fill(0);
  let offsets = 0;
  let radii = 0;
  for (const point of loop) {
    const { side, offset, along } = place(point, corners);
    offsets += offset;
    radii += distance(point, middle);
    const a = corners[side]!;
    const b = corners[(side + 1) % count]!;
    const outside = Math.sign(cross(a, b, point)) !== Math.sign(cross(a, b, inside));
    const signed = outside ? offset : -offset;
    // Stryker disable next-line EqualityOperator: differs only for a point exactly at a quarter of its side
    if (along >= ROUNDNESS_MIDDLE_FROM && along <= ROUNDNESS_MIDDLE_TO) {
      middleSum[side]! += signed;
      middleCount[side]!++;
    } else {
      endsSum[side]! += signed;
      endsCount[side]!++;
    }
  }
  const meanRadius = radii / loop.length;
  let roundness = 0;
  // How far each side bows outwards, as a share of its length; the two zeros stand for sides
  // that do not bow, so that the two largest are never negative.
  const bows = [0, 0];
  for (let side = 0; side < count; side++) {
    if (middleCount[side]! < ROUNDNESS_MIN_POINTS || endsCount[side]! < ROUNDNESS_MIN_POINTS) {
      continue;
    }
    const bow = middleSum[side]! / middleCount[side]! - endsSum[side]! / endsCount[side]!;
    roundness += (lengths[side]! * bow) / perimeter / meanRadius;
    bows.push(bow / lengths[side]!);
  }
  bows.sort((a, b) => b - a);

  return {
    corners,
    roundness,
    sideRoundness: bows[0]!,
    nextSideRoundness: bows[1]!,
    residual: offsets / radii,
    sideRatio: Math.min(...lengths) / (perimeter / count),
    sameTurn: clockwise === 0 || clockwise === count,
    smallestTurn,
  };
}

/**
 * Reads a closed outline as a polygon. The outline is the points of one stroke, or of several
 * strokes joined end to end. The reading does not depend on how the outline is turned or on
 * where along it the drawing began. It is remembered for each outline, like its fit.
 */
export const readPolygon: (outline: readonly Vec[]) => PolygonReading = remembered(read);

/**
 * Whether the reading is of a figure with straight sides: its sides do not bow, the corner
 * polygon lies close to the outline, and no side is a small fraction of the others (which is
 * what a corner found by mistake on a curve leaves behind).
 */
export function isStraightSided(reading: PolygonReading): boolean {
  return (
    reading.roundness <= STRAIGHT_MAX_ROUNDNESS &&
    reading.sideRoundness <= STRAIGHT_MAX_SIDE_ROUNDNESS &&
    reading.nextSideRoundness <= STRAIGHT_MAX_NEXT_SIDE_ROUNDNESS &&
    reading.residual <= STRAIGHT_MAX_RESIDUAL &&
    reading.sideRatio >= STRAIGHT_MIN_SIDE_RATIO
  );
}
