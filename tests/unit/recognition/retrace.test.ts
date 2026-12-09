import { describe, expect, it } from 'vitest';
import type { Vec } from '../../../src/core/geometry';
import { retraceDistance } from '../../../src/core/recognition/retrace';
import {
  JOIN_TOLERANCE_PX,
  RETRACE_STEP_PX,
  RETRACE_TOLERANCE_PX,
} from '../../../src/core/recognition/thresholds';
import { closed, ellipseOutline } from '../../support/figures';

// A square of 100 px with its top-left corner at (100, 100), a point every 2 px.
const SQUARE = closed([
  { x: 100, y: 100 },
  { x: 200, y: 100 },
  { x: 200, y: 200 },
  { x: 100, y: 200 },
]);
/** The corners only: the last side, from (100, 200) back to (100, 100), is not listed. */
const CORNERS: Vec[] = [
  { x: 100, y: 100 },
  { x: 200, y: 100 },
  { x: 200, y: 200 },
  { x: 100, y: 200 },
];
const line = (...coords: readonly (readonly [number, number])[]): Vec[] =>
  coords.map(([x, y]) => ({ x, y }));

describe('retraceDistance', () => {
  it('holds these values', () => {
    expect(RETRACE_TOLERANCE_PX).toBe(12);
    expect(RETRACE_TOLERANCE_PX).toBe(JOIN_TOLERANCE_PX);
    expect(RETRACE_STEP_PX).toBe(4);
  });

  describe('a stroke that runs along the outline', () => {
    it('is no distance away when it lies on a side', () => {
      expect(retraceDistance(line([110, 100], [190, 100]), SQUARE)).toBe(0);
      expect(retraceDistance(line([200, 190], [200, 120]), SQUARE)).toBe(0);
    });

    it('is its own distance away when it runs beside a side', () => {
      expect(retraceDistance(line([110, 105], [190, 105]), SQUARE)).toBeCloseTo(5, 9);
      // Outside the shape counts the same as inside.
      expect(retraceDistance(line([110, 95], [190, 95]), SQUARE)).toBeCloseTo(5, 9);
    });

    it('is the mean of its distances when it slants', () => {
      // From on the side to 8 px inside it: 4 px on average.
      expect(retraceDistance(line([110, 100], [190, 108]), SQUARE)).toBeCloseTo(4, 1);
    });

    it('may go round a corner', () => {
      expect(retraceDistance(line([150, 100], [200, 100], [200, 150]), SQUARE)).toBe(0);
      // Cutting the corner a little: at most 7.1 px from it.
      const cut = retraceDistance(line([180, 100], [200, 120]), SQUARE);
      expect(cut).toBeGreaterThan(0);
      expect(cut).toBeLessThan(7.1);
    });

    it('may run along the side that closes the outline, which has no points of its own', () => {
      expect(retraceDistance(line([100, 190], [100, 110]), CORNERS)).toBe(0);
      expect(retraceDistance(line([104, 190], [104, 110]), CORNERS)).toBeCloseTo(4, 9);
    });

    it('may be a single point', () => {
      expect(retraceDistance(line([150, 103]), SQUARE)).toBeCloseTo(3, 9);
      expect(retraceDistance(line([150, 150]), SQUARE)).toBeNull();
    });

    it('may run along a curve', () => {
      const circle = ellipseOutline(60, 60);
      const arc = Array.from({ length: 31 }, (_, i) => ({
        x: 200 + 57 * Math.cos((i * Math.PI) / 60),
        y: 200 + 57 * Math.sin((i * Math.PI) / 60),
      }));
      expect(retraceDistance(arc, circle)).toBeCloseTo(3, 1);
    });
  });

  describe('a stroke that leaves the outline', () => {
    it('is not along it when it leads away at one end', () => {
      // On the top side at first, then out to 30 px above it.
      expect(retraceDistance(line([110, 100], [150, 100], [190, 70]), SQUARE)).toBeNull();
    });

    it('is not along it when it crosses the inside', () => {
      expect(retraceDistance(line([100, 150], [200, 150]), SQUARE)).toBeNull();
      expect(retraceDistance(line([100, 100], [200, 200]), SQUARE)).toBeNull();
    });

    it('is not along it when only the points it was drawn with are on the outline', () => {
      // Two points on opposite sides, and nothing recorded in between.
      expect(retraceDistance(line([150, 100], [150, 200]), SQUARE)).toBeNull();
      // Three points, all on the outline, with a short cut across a corner between them.
      expect(retraceDistance(line([150, 100], [200, 150], [150, 200]), SQUARE)).toBeNull();
    });

    it('is not along it when it is somewhere else', () => {
      expect(retraceDistance(line([400, 400], [450, 400]), SQUARE)).toBeNull();
    });
  });

  describe('how far from the outline is still along it', () => {
    it('is the tolerance, and no further', () => {
      expect(retraceDistance(line([120, 112], [180, 112]), SQUARE)).toBeCloseTo(12, 9);
      expect(retraceDistance(line([120, 112.01], [180, 112.01]), SQUARE)).toBeNull();
      expect(retraceDistance(line([110, 88], [190, 88]), SQUARE)).toBeCloseTo(12, 9);
      expect(retraceDistance(line([110, 87.99], [190, 87.99]), SQUARE)).toBeNull();
    });

    it('holds at every place on the stroke: one place too far is enough', () => {
      // A stroke along the side with a spike of 13 px in its middle.
      expect(
        retraceDistance(line([110, 100], [148, 100], [150, 113], [152, 100], [190, 100]), SQUARE),
      ).toBeNull();
      // The same with a spike of 11 px.
      expect(
        retraceDistance(line([110, 100], [148, 100], [150, 111], [152, 100], [190, 100]), SQUARE),
      ).not.toBeNull();
    });

    it('is tested at steps of 4 px along the stroke', () => {
      // Two points on the top side, 40 px apart: the stroke between them is on the side.
      expect(retraceDistance(line([130, 100], [170, 100]), SQUARE)).toBe(0);
      // A stroke of 8 px is tested at its ends and its middle: (150, 108), (150, 112) and
      // (150, 116). The last one is too far.
      expect(retraceDistance(line([150, 108], [150, 116]), SQUARE)).toBeNull();
      expect(retraceDistance(line([150, 104], [150, 112]), SQUARE)).toBeCloseTo(8, 9);
      // A stroke of 6 px is tested at three places too, not only at its ends: the mean of
      // 6, 9 and 12 px is 9, where the ends alone would give the same; with a bend the
      // places differ from the points.
      expect(retraceDistance(line([150, 106], [150, 112]), SQUARE)).toBeCloseTo(9, 9);
      expect(retraceDistance(line([150, 100], [150, 110], [160, 110]), SQUARE)).toBeCloseTo(
        (0 + 4 + 8 + 10 + 10 + 10) / 6,
        9,
      );
    });
  });

  describe('nothing to measure', () => {
    it('is not along anything when the stroke or the outline is empty', () => {
      expect(retraceDistance([], SQUARE)).toBeNull();
      expect(retraceDistance(line([110, 100], [190, 100]), [])).toBeNull();
    });

    it('measures from the point when the outline is one point', () => {
      expect(retraceDistance(line([103, 104]), line([100, 100]))).toBeCloseTo(5, 9);
    });
  });
});
