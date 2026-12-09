import { distanceToSegment, pathLength, resample, type Vec } from '../geometry';
import { RETRACE_STEP_PX, RETRACE_TOLERANCE_PX } from './thresholds';

/**
 * How far a point is from a closed outline: from its nearest side, the closing one included.
 * Nothing is near an outline without points.
 */
function distanceToOutline(point: Vec, outline: readonly Vec[]): number {
  let nearest = Infinity;
  for (let i = 0; i < outline.length; i++) {
    nearest = Math.min(
      nearest,
      distanceToSegment(point, outline[i]!, outline[(i + 1) % outline.length]!),
    );
  }
  return nearest;
}

/**
 * How far a stroke runs from a closed outline on average, in pixels, when it runs along the
 * outline for its whole length (research R13); `null` when it leaves the outline anywhere by
 * more than the retrace tolerance, as a stroke does that crosses the inside of the shape or
 * leads away from it. The stroke is tested at even steps along its length, not only at the
 * points it was recorded with, so a straight line between two places on the outline is found
 * out where it crosses the inside.
 */
export function retraceDistance(stroke: readonly Vec[], outline: readonly Vec[]): number | null {
  if (stroke.length === 0) {
    return null;
  }
  const steps = Math.ceil(pathLength(stroke) / RETRACE_STEP_PX);
  const places = resample(stroke, steps + 1);
  let total = 0;
  for (const place of places) {
    const distance = distanceToOutline(place, outline);
    if (distance > RETRACE_TOLERANCE_PX) {
      return null;
    }
    total += distance;
  }
  return total / places.length;
}
