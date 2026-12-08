import type { Point } from '../model';

/** A press and release that travels less than this many pixels in total is a tap, not a stroke. */
export const TAP_THRESHOLD_PX = 3;

/**
 * Turns pointer presses, moves and releases into strokes. It knows nothing about the browser:
 * it is given pointer ids, positions and times, and applies the rules of drawing. Only one
 * pointer draws at a time, a tap makes no stroke, and times are measured from the start of
 * the stroke and never go backwards.
 */
export class StrokeCapture {
  private pointerId: number | null = null;
  private startedAt = 0;
  private points: Point[] = [];
  private travelled = 0;

  /** Whether a stroke is in progress. */
  get active(): boolean {
    return this.pointerId !== null;
  }

  /** The points of the stroke in progress so far; empty when none is. */
  get pointsSoFar(): readonly Point[] {
    return this.points;
  }

  /** The most recent point of the stroke in progress, or `null`. */
  get lastPoint(): Point | null {
    return this.points[this.points.length - 1] ?? null;
  }

  /** A pointer was pressed. Returns whether it began a stroke; it does not while another is drawing. */
  begin(pointerId: number, x: number, y: number, time: number): boolean {
    if (this.pointerId !== null) {
      return false;
    }
    this.pointerId = pointerId;
    this.startedAt = time;
    this.points = [{ x, y, t: 0 }];
    this.travelled = 0;
    return true;
  }

  /**
   * A pointer moved. Returns whether a point was added: only the drawing pointer adds points,
   * and only when it has actually changed position.
   */
  move(pointerId: number, x: number, y: number, time: number): boolean {
    const last = this.lastPoint;
    if (pointerId !== this.pointerId || last === null || (last.x === x && last.y === y)) {
      return false;
    }
    this.travelled += Math.hypot(x - last.x, y - last.y);
    this.points.push({ x, y, t: Math.max(last.t, time - this.startedAt) });
    return true;
  }

  /**
   * A pointer was released at the given position. Returns the finished stroke's points, or
   * `null` when the pointer was not the one drawing or the stroke was only a tap.
   */
  end(pointerId: number, x: number, y: number, time: number): readonly Point[] | null {
    if (pointerId !== this.pointerId) {
      return null;
    }
    this.move(pointerId, x, y, time);
    const points = this.points;
    const travelled = this.travelled;
    this.reset();
    return travelled < TAP_THRESHOLD_PX ? null : points;
  }

  /** The system took the pointer away. Returns whether a stroke in progress was discarded. */
  cancel(pointerId: number): boolean {
    if (pointerId !== this.pointerId) {
      return false;
    }
    this.reset();
    return true;
  }

  private reset(): void {
    this.pointerId = null;
    this.points = [];
    this.travelled = 0;
  }
}
