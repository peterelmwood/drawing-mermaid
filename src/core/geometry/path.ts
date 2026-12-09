import { distance, type Vec } from './point';

/** Total length of the polyline through the points. */
export function pathLength(points: readonly Vec[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += distance(points[i - 1]!, points[i]!);
  }
  return total;
}

/**
 * `count` points spaced evenly along the polyline, starting at its first point and ending at
 * its last. A polyline with no length gives `count` copies of its first point; an empty one
 * gives an empty list.
 */
export function resample(points: readonly Vec[], count: number): Vec[] {
  const first = points[0];
  if (first === undefined || count < 1) {
    return [];
  }
  const total = pathLength(points);
  if (count === 1 || total === 0) {
    return Array.from({ length: count }, () => ({ x: first.x, y: first.y }));
  }
  const step = total / (count - 1);
  const result: Vec[] = [{ x: first.x, y: first.y }];
  let travelled = 0;
  let segment = 1;
  let segmentStart = first;
  while (result.length < count - 1 && segment < points.length) {
    const segmentEnd = points[segment]!;
    const length = distance(segmentStart, segmentEnd);
    const target = step * result.length;
    if (travelled + length >= target && length > 0) {
      const ratio = (target - travelled) / length;
      result.push({
        x: segmentStart.x + (segmentEnd.x - segmentStart.x) * ratio,
        y: segmentStart.y + (segmentEnd.y - segmentStart.y) * ratio,
      });
    } else {
      travelled += length;
      segmentStart = segmentEnd;
      segment++;
    }
  }
  const last = points[points.length - 1]!;
  while (result.length < count) {
    result.push({ x: last.x, y: last.y });
  }
  return result;
}

/**
 * How sharply a path turns at `b` when travelling from `a` through `b` to `c`, in degrees:
 * 0 means straight on, 180 means a full reversal. A zero-length leg counts as no turn.
 */
export function turnAngle(a: Vec, b: Vec, c: Vec): number {
  const inX = b.x - a.x;
  const inY = b.y - a.y;
  const outX = c.x - b.x;
  const outY = c.y - b.y;
  const inLength = Math.hypot(inX, inY);
  const outLength = Math.hypot(outX, outY);
  if (inLength === 0 || outLength === 0) {
    return 0;
  }
  const cosine = (inX * outX + inY * outY) / (inLength * outLength);
  return (Math.acos(Math.min(1, Math.max(-1, cosine))) * 180) / Math.PI;
}

/** Distance from a point to the nearest place on the straight line from `a` to `b`. */
export function distanceToSegment(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) {
    return distance(p, a);
  }
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared));
  return distance(p, { x: a.x + dx * t, y: a.y + dy * t });
}

/**
 * The polyline reduced to its significant corners (Ramer-Douglas-Peucker): every removed
 * point lies within `tolerance` of the simplified line. The first and last points are kept.
 */
export function simplify(points: readonly Vec[], tolerance: number): Vec[] {
  if (points.length <= 2) {
    return points.map((p) => ({ x: p.x, y: p.y }));
  }
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const pending: [number, number][] = [[0, points.length - 1]];
  while (pending.length > 0) {
    const [start, end] = pending.pop()!;
    let farthest = -1;
    let farthestDistance = tolerance;
    for (let i = start + 1; i < end; i++) {
      const d = distanceToSegment(points[i]!, points[start]!, points[end]!);
      if (d > farthestDistance) {
        farthest = i;
        farthestDistance = d;
      }
    }
    if (farthest !== -1) {
      keep[farthest] = true;
      pending.push([start, farthest], [farthest, end]);
    }
  }
  const result: Vec[] = [];
  points.forEach((p, i) => {
    if (keep[i] === true) {
      result.push({ x: p.x, y: p.y });
    }
  });
  return result;
}

/** Distance from a point to the nearest place on the polyline. */
export function distanceToPath(p: Vec, points: readonly Vec[]): number {
  const first = points[0];
  if (first === undefined) {
    return Infinity;
  }
  let best = distance(p, first);
  for (let i = 1; i < points.length; i++) {
    best = Math.min(best, distanceToSegment(p, points[i - 1]!, points[i]!));
  }
  return best;
}
