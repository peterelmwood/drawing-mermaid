import { boundsOf, center, diagonal, distance, resample, type Bounds, type Vec } from '../geometry';
import type { NodeShape } from '../model';
import { remembered } from './memo';
import { isStraightSided, readPolygon } from './polygon';
import {
  CIRCLE_MAX_EXPONENT,
  CIRCLE_MIN_EXPONENT,
  CLOSURE_GAP_RATIO,
  DIAMOND_MAX_EXPONENT,
  EXPONENT_CANDIDATES,
  FIT_SAMPLES,
  HEXAGON_CORNERS,
  HEXAGON_MIN_TURN_DEGREES,
  EVEN_SLANT_TOLERANCE_DEGREES,
  HOPELESS_FIT_DEVIATION,
  LONG_SHAPE_MIN_VARIANCE_RATIO,
  MAX_FIT_DEVIATION,
  MAX_TILT_DEGREES,
  MAX_WINDING_TURNS,
  MIN_SHAPE_SIDE,
  MIN_WINDING_TURNS,
  POLYGON_WINS_RATIO,
  RECTANGLE_MIN_EXPONENT,
  REFUSED_POLYGON_MIN_CORNERS,
  REFUSED_POLYGON_MIN_TURN_SHARE,
  ROUNDED_MAX_EXPONENT,
  ROUNDED_MIN_EXPONENT,
  TILT_MIN_EDGE_AGREEMENT,
  TILT_MIN_VARIANCE_RATIO,
  TILT_OFFSETS_DEGREES,
} from './thresholds';

/** Whether a path ends near enough to where it began to be the outline of a shape. */
export function isClosed(points: readonly Vec[]): boolean {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) {
    return false;
  }
  const size = diagonal(boundsOf(points));
  return size > 0 && distance(first, last) <= CLOSURE_GAP_RATIO * size;
}

/** A shape that the exponent of a superellipse stands for. A hexagon is not one of them. */
export type ExponentShape = Exclude<NodeShape, 'hexagon'>;

/** The shape that a fitted exponent stands for, or `null` when it falls between the bands. */
export function classifyExponent(exponent: number): ExponentShape | null {
  if (exponent <= DIAMOND_MAX_EXPONENT) {
    return 'diamond';
  }
  if (exponent >= CIRCLE_MIN_EXPONENT && exponent <= CIRCLE_MAX_EXPONENT) {
    return 'circle';
  }
  if (exponent >= ROUNDED_MIN_EXPONENT && exponent <= ROUNDED_MAX_EXPONENT) {
    return 'rounded';
  }
  if (exponent >= RECTANGLE_MIN_EXPONENT) {
    return 'rectangle';
  }
  return null;
}

/**
 * The `r` for which the point `(u, v)` lies on the curve `u^p + v^p = r^p`; neither coordinate
 * is negative. Written as the larger coordinate times a factor of the ratio of the two, which
 * takes two powers instead of three and none at all for a point on an axis.
 */
function radiusOf(u: number, v: number, exponent: number): number {
  const larger = Math.max(u, v);
  const smaller = Math.min(u, v);
  if (smaller === 0 || exponent === Infinity) {
    return larger;
  }
  return larger * Math.pow(1 + Math.pow(smaller / larger, exponent), 1 / exponent);
}

/**
 * How unevenly the points follow a superellipse `|u|^p + |v|^p = r^p` in the given box: the
 * mean difference between each point's `r` and the average `r`, as a share of that average.
 * Zero means every point is on one such curve. The curve's size is left free because a hand
 * wobbles to both sides of the line it means, while the box only sees the outermost wobble.
 *
 * Round exponents (diamonds, ellipses) are measured with the box stretched to a square. Boxy
 * exponents (rounded rectangles, rectangles) are measured with the straight middle of the
 * longer side taken out instead, because the corners of a long rounded rectangle are as round
 * as those of a short one, and stretching would flatten them.
 */
export function deviationFrom(points: readonly Vec[], box: Bounds, exponent: number): number {
  const middle = center(box);
  const halfWidth = box.width / 2;
  const halfHeight = box.height / 2;
  const boxy = exponent >= ROUNDED_MIN_EXPONENT;
  const half = Math.min(halfWidth, halfHeight);
  const radii = points.map((point) => {
    const dx = Math.abs(point.x - middle.x);
    const dy = Math.abs(point.y - middle.y);
    const u = boxy ? Math.max(0, dx - (halfWidth - half)) / half : dx / halfWidth;
    const v = boxy ? Math.max(0, dy - (halfHeight - half)) / half : dy / halfHeight;
    return radiusOf(u, v, exponent);
  });
  let mean = 0;
  for (const radius of radii) {
    mean += radius / radii.length;
  }
  let total = 0;
  for (const radius of radii) {
    total += Math.abs(radius - mean);
  }
  return total / radii.length / mean;
}

/** The candidate exponent that the points fit best, and how well they fit it. */
export function fitExponent(
  points: readonly Vec[],
  box: Bounds,
): { exponent: number; deviation: number } {
  let exponent = Infinity;
  let deviation = Infinity;
  for (const candidate of EXPONENT_CANDIDATES) {
    const candidateDeviation = deviationFrom(points, box, candidate);
    if (candidateDeviation < deviation) {
      exponent = candidate;
      deviation = candidateDeviation;
    }
  }
  return { exponent, deviation };
}

/** The angle measured from the nearest axis: a value from -45 to 45 degrees, in radians. */
function nearestAxis(radians: number): number {
  const quarter = Math.PI / 2;
  return radians - quarter * Math.round(radians / quarter);
}

/**
 * The turn that lays a long axis at the given angle along the nearer of horizontal and
 * vertical: a value from about -45 to 45 degrees, in radians. An axis at 45 degrees either
 * way, give or take the tolerance, is laid horizontally (002 FR-069).
 */
function towardsNearerAxis(radians: number): number {
  // Stryker disable next-line EqualityOperator: differs only for an axis exactly at the limit
  if (Math.abs(radians) <= ((45 + EVEN_SLANT_TOLERANCE_DEGREES) * Math.PI) / 180) {
    return radians;
  }
  return radians - Math.sign(radians) * (Math.PI / 2);
}

/**
 * How far the shape is rotated away from upright, in radians (positive is clockwise on
 * screen), or zero when that cannot be told. A long shape shows its tilt by its long axis,
 * and is read at any angle (002 research R14). A compact one shows it by the directions of
 * its edges, and only up to the allowed tilt: a square on its corner is a diamond, not a
 * square that needs straightening.
 */
export function estimateTilt(points: readonly Vec[]): number {
  if (points.length < 4) {
    return 0;
  }
  // A closed outline ends where it began; counting that place twice would pull the long
  // axis towards it.
  const once = points.slice(0, -1);
  const count = once.length;
  let meanX = 0;
  let meanY = 0;
  for (const point of once) {
    meanX += point.x / count;
    meanY += point.y / count;
  }
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (const point of once) {
    const dx = point.x - meanX;
    const dy = point.y - meanY;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  const spread = Math.hypot(xx - yy, 2 * xy);
  const major = (xx + yy + spread) / 2;
  const minor = (xx + yy - spread) / 2;

  let tilt: number | null = null;
  if (minor > 0 && major / minor >= TILT_MIN_VARIANCE_RATIO) {
    const longAxis = 0.5 * Math.atan2(2 * xy, xx - yy);
    if (major / minor >= LONG_SHAPE_MIN_VARIANCE_RATIO) {
      return towardsNearerAxis(longAxis);
    }
    tilt = nearestAxis(longAxis);
  } else {
    // Edge directions, with angles multiplied by four so that the four sides of a box agree.
    let cosine = 0;
    let sine = 0;
    let length = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      const segment = distance(a, b);
      const angle = 4 * Math.atan2(b.y - a.y, b.x - a.x);
      cosine += segment * Math.cos(angle);
      sine += segment * Math.sin(angle);
      length += segment;
    }
    if (length > 0 && Math.hypot(cosine, sine) / length >= TILT_MIN_EDGE_AGREEMENT) {
      tilt = Math.atan2(sine, cosine) / 4;
    }
  }
  if (tilt === null || Math.abs(tilt) > (MAX_TILT_DEGREES * Math.PI) / 180) {
    return 0;
  }
  return tilt;
}

/** How many times the path goes around a point, as a number of full turns (always positive). */
export function windingTurns(points: readonly Vec[], around: Vec): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const from = Math.atan2(a.y - around.y, a.x - around.x);
    const to = Math.atan2(b.y - around.y, b.x - around.x);
    let step = to - from;
    if (step > Math.PI) step -= 2 * Math.PI;
    if (step < -Math.PI) step += 2 * Math.PI;
    total += step;
  }
  return Math.abs(total) / (2 * Math.PI);
}

export interface ShapeFit {
  readonly shape: NodeShape;
  /**
   * The best exponent found and how well it fitted. A hexagon is told by its corners, not by
   * these; they are then what the exponent fit made of it, for diagnosis.
   */
  readonly exponent: number;
  readonly deviation: number;
  /**
   * How far the outline is turned away from upright as the fit read it, in radians (positive
   * is clockwise on screen).
   */
  readonly tilt: number;
  /**
   * For a long shape read at more than the tilt allowed to a compact one: the outline's box
   * once it is turned back by `tilt` about `pivot`, which has the shape's own length and
   * width. `null` for every other shape; its box is the box of the outline as drawn.
   */
  readonly straightened: Straightened | null;
}

/** The box of an outline turned upright about `pivot`, the middle of the outline as drawn. */
export interface Straightened {
  readonly bounds: Bounds;
  readonly pivot: Vec;
}

/**
 * Why an outline was not recognized as a shape. `polygon` is an outline of straight sides
 * that is none of the shapes: a pentagon, an octagon, a trapezoid.
 */
export type FitRefusal = 'open' | 'small' | 'winding' | 'poor' | 'ambiguous' | 'polygon';

export type FitOutcome =
  | { readonly ok: true; readonly fit: ShapeFit }
  | { readonly ok: false; readonly reason: 'open' | 'small' | 'winding' }
  | {
      readonly ok: false;
      readonly reason: 'poor' | 'ambiguous' | 'polygon';
      /** The best exponent found and how well it fitted, for diagnosis. */
      readonly exponent: number;
      readonly deviation: number;
    };

/** The points turned about `pivot` by `radians` (positive is clockwise on screen). */
function turned(points: readonly Vec[], pivot: Vec, radians: number): Vec[] {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return points.map((point) => {
    const dx = point.x - pivot.x;
    const dy = point.y - pivot.y;
    return { x: pivot.x + dx * cos - dy * sin, y: pivot.y + dx * sin + dy * cos };
  });
}

/**
 * Decides which shape, if any, an outline is. The outline is the points of one stroke, or of
 * several strokes joined end to end. Anything not confidently one of the five shapes is
 * refused, with the reason.
 *
 * Two readings decide together (002 research R12). The exponent fit tells the four shapes of
 * the first version apart. The polygon reading tells whether the sides are straight and how
 * many corners there are: it finds the hexagon, and it refuses a figure of five or more
 * straight sides, which the exponent fit would otherwise take for something round.
 *
 * The answer for an outline is remembered: fitting is the costly part of recognition, and a
 * stroke that was refused once would otherwise be fitted again by every later pass.
 */
export const fitShape: (outline: readonly Vec[]) => FitOutcome = remembered(fitOutline);

function fitOutline(outline: readonly Vec[]): FitOutcome {
  if (!isClosed(outline)) {
    return { ok: false, reason: 'open' };
  }
  const drawn = boundsOf(outline);
  if (drawn.width < MIN_SHAPE_SIDE || drawn.height < MIN_SHAPE_SIDE) {
    return { ok: false, reason: 'small' };
  }
  const sampled = resample(outline, FIT_SAMPLES);
  const pivot = center(drawn);
  const turns = windingTurns(sampled, pivot);
  if (turns < MIN_WINDING_TURNS || turns > MAX_WINDING_TURNS) {
    return { ok: false, reason: 'winding' };
  }

  // The estimate of the tilt is only good to a few degrees, and a long box is sensitive to
  // less than that. So the fit is tried a little to each side as well, and the straightest
  // reading (the one that fits best) is the one that counts.
  const estimate = estimateTilt(sampled);
  let exponent = Infinity;
  let deviation = Infinity;
  let tilt = estimate;
  for (const offset of TILT_OFFSETS_DEGREES) {
    const by = (offset * Math.PI) / 180;
    // Stryker disable next-line ArithmeticOperator: the offsets are tried to both sides alike
    const tried = estimate + by;
    const upright = turned(sampled, pivot, -tried);
    const fit = fitExponent(upright, boundsOf(upright));
    if (fit.deviation < deviation) {
      exponent = fit.exponent;
      deviation = fit.deviation;
      tilt = tried;
    }
    if (deviation > HOPELESS_FIT_DEVIATION) {
      break;
    }
  }
  const read = (shape: NodeShape, by: number): FitOutcome => {
    // Only the long axis of a long shape gives an estimate beyond the allowed tilt.
    // Stryker disable next-line EqualityOperator: differs only for an estimate exactly at the limit
    const slanted = Math.abs(estimate) > (MAX_TILT_DEGREES * Math.PI) / 180;
    const straightened = slanted ? { bounds: boundsOf(turned(outline, pivot, -by)), pivot } : null;
    return { ok: true, fit: { shape, exponent, deviation, tilt: by, straightened } };
  };

  const polygon = readPolygon(outline);
  if (isStraightSided(polygon)) {
    const corners = polygon.corners.length;
    if (
      corners === HEXAGON_CORNERS &&
      polygon.sameTurn &&
      // Stryker disable next-line EqualityOperator: differs only for a turn of exactly the limit
      polygon.smallestTurn >= HEXAGON_MIN_TURN_DEGREES
    ) {
      // The offsets were tried for the exponent fit, which says nothing about a hexagon.
      return read('hexagon', estimate);
    }
    // A polygon of five corners or more is none of the shapes. It has to be clearly the
    // better account of the outline, though, and its corners real ones: a rectangle with a
    // corner found by mistake on a wobbling side is straight-sided too.
    // Stryker disable next-line EqualityOperator: differs only when the two are exactly equal
    const polygonWins = polygon.residual < POLYGON_WINS_RATIO * deviation;
    // Stryker disable next-line EqualityOperator: differs only for turns of exactly that share
    const evenTurns = polygon.smallestTurn * corners >= REFUSED_POLYGON_MIN_TURN_SHARE * 360;
    if (corners >= REFUSED_POLYGON_MIN_CORNERS && polygonWins && evenTurns) {
      return { ok: false, reason: 'polygon', exponent, deviation };
    }
  }

  if (deviation > MAX_FIT_DEVIATION) {
    return { ok: false, reason: 'poor', exponent, deviation };
  }
  const shape = classifyExponent(exponent);
  if (shape === null) {
    return { ok: false, reason: 'ambiguous', exponent, deviation };
  }
  return read(shape, tilt);
}
