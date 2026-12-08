import { describe, expect, it } from 'vitest';
import { strokeProblem } from '../../../src/core/model';
import { StrokeCapture, TAP_THRESHOLD_PX } from '../../../src/core/session';

describe('TAP_THRESHOLD_PX', () => {
  it('is 3 pixels', () => {
    expect(TAP_THRESHOLD_PX).toBe(3);
  });
});

describe('StrokeCapture', () => {
  describe('drawing one stroke', () => {
    it('gives the pressed, moved and released positions with times measured from the press', () => {
      const capture = new StrokeCapture();
      expect(capture.begin(1, 10, 20, 5000)).toBe(true);
      expect(capture.move(1, 14, 23, 5016)).toBe(true);
      expect(capture.move(1, 20, 23, 5033)).toBe(true);
      expect(capture.end(1, 20, 31, 5050)).toEqual([
        { x: 10, y: 20, t: 0 },
        { x: 14, y: 23, t: 16 },
        { x: 20, y: 23, t: 33 },
        { x: 20, y: 31, t: 50 },
      ]);
    });

    it('does not add the release position again when the pointer is already there', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.move(1, 30, 40, 5010);
      expect(capture.end(1, 30, 40, 5025)).toEqual([
        { x: 10, y: 20, t: 0 },
        { x: 30, y: 40, t: 10 },
      ]);
    });

    it('makes a stroke from a press and a release alone when they are far enough apart', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      expect(capture.end(1, 10, 60, 5040)).toEqual([
        { x: 10, y: 20, t: 0 },
        { x: 10, y: 60, t: 40 },
      ]);
    });

    it('adds nothing for a move to the position the pointer is already at', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      expect(capture.move(1, 10, 20, 5010)).toBe(false);
      expect(capture.lastPoint).toEqual({ x: 10, y: 20, t: 0 });
      capture.move(1, 30, 40, 5020);
      expect(capture.move(1, 30, 40, 5030)).toBe(false);
      expect(capture.end(1, 50, 60, 5040)).toEqual([
        { x: 10, y: 20, t: 0 },
        { x: 30, y: 40, t: 20 },
        { x: 50, y: 60, t: 40 },
      ]);
    });

    it('adds a point for a move that changes only x', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 0);
      expect(capture.move(1, 15, 20, 10)).toBe(true);
      expect(capture.lastPoint).toEqual({ x: 15, y: 20, t: 10 });
    });

    it('adds a point for a move that changes only y', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 0);
      expect(capture.move(1, 10, 25, 10)).toBe(true);
      expect(capture.lastPoint).toEqual({ x: 10, y: 25, t: 10 });
    });

    it('never lets a time go backwards, even when the given times do', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 0, 0, 1000);
      capture.move(1, 10, 0, 1030);
      capture.move(1, 20, 0, 1010);
      capture.move(1, 30, 0, 900);
      capture.move(1, 40, 0, 1050);
      const points = capture.end(1, 50, 0, 1040);
      expect(points).toEqual([
        { x: 0, y: 0, t: 0 },
        { x: 10, y: 0, t: 30 },
        { x: 20, y: 0, t: 30 },
        { x: 30, y: 0, t: 30 },
        { x: 40, y: 0, t: 50 },
        { x: 50, y: 0, t: 50 },
      ]);
      expect(strokeProblem({ id: 's1', points: points!, held: false })).toBeNull();
    });

    it('keeps the time at 0 for a move reported as earlier than the press', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 0, 0, 1000);
      capture.move(1, 10, 0, 990);
      expect(capture.lastPoint).toEqual({ x: 10, y: 0, t: 0 });
    });
  });

  describe('active and lastPoint', () => {
    it('is not active and has no last point before anything is drawn', () => {
      const capture = new StrokeCapture();
      expect(capture.active).toBe(false);
      expect(capture.lastPoint).toBeNull();
    });

    it('is active from the press, with the newest point as the last point', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      expect(capture.active).toBe(true);
      expect(capture.lastPoint).toEqual({ x: 10, y: 20, t: 0 });
      capture.move(1, 14, 23, 5016);
      expect(capture.active).toBe(true);
      expect(capture.lastPoint).toEqual({ x: 14, y: 23, t: 16 });
    });

    it('is not active and has no last point after the release', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.end(1, 50, 60, 5050);
      expect(capture.active).toBe(false);
      expect(capture.lastPoint).toBeNull();
    });

    it('is not active and has no last point after a tap', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.end(1, 10, 20, 5050);
      expect(capture.active).toBe(false);
      expect(capture.lastPoint).toBeNull();
    });

    it('is not active and has no last point after a cancel', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.move(1, 50, 60, 5010);
      capture.cancel(1);
      expect(capture.active).toBe(false);
      expect(capture.lastPoint).toBeNull();
    });
  });

  describe('pointsSoFar', () => {
    it('is empty before anything is drawn', () => {
      expect(new StrokeCapture().pointsSoFar).toEqual([]);
    });

    it('is every point of the stroke in progress, in order', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 100);
      expect(capture.pointsSoFar).toEqual([{ x: 10, y: 20, t: 0 }]);
      capture.move(1, 14, 23, 116);
      capture.move(1, 20, 30, 132);
      expect(capture.pointsSoFar).toEqual([
        { x: 10, y: 20, t: 0 },
        { x: 14, y: 23, t: 16 },
        { x: 20, y: 30, t: 32 },
      ]);
    });

    it('is empty again after the release, a tap and a cancel', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 0);
      capture.end(1, 30, 40, 10);
      expect(capture.pointsSoFar).toEqual([]);
      capture.begin(1, 10, 20, 0);
      capture.end(1, 10, 20, 10);
      expect(capture.pointsSoFar).toEqual([]);
      capture.begin(1, 10, 20, 0);
      capture.cancel(1);
      expect(capture.pointsSoFar).toEqual([]);
    });
  });

  describe('with nothing in progress', () => {
    it('ignores a move, a release and a cancel', () => {
      const capture = new StrokeCapture();
      expect(capture.move(1, 10, 20, 0)).toBe(false);
      expect(capture.end(1, 50, 60, 10)).toBeNull();
      expect(capture.cancel(1)).toBe(false);
      expect(capture.active).toBe(false);
      expect(capture.lastPoint).toBeNull();
    });
  });

  describe('a second pointer while the first draws', () => {
    it('does not begin a stroke', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      expect(capture.begin(2, 300, 300, 5005)).toBe(false);
      expect(capture.lastPoint).toEqual({ x: 10, y: 20, t: 0 });
    });

    it('adds no points when it moves', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      expect(capture.move(2, 300, 300, 5005)).toBe(false);
      expect(capture.lastPoint).toEqual({ x: 10, y: 20, t: 0 });
    });

    it('does not finish the stroke when it is released', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.move(1, 30, 40, 5010);
      expect(capture.end(2, 300, 300, 5015)).toBeNull();
      expect(capture.active).toBe(true);
      expect(capture.lastPoint).toEqual({ x: 30, y: 40, t: 10 });
    });

    it('does not discard the stroke when it is cancelled', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.move(1, 30, 40, 5010);
      expect(capture.cancel(2)).toBe(false);
      expect(capture.active).toBe(true);
      expect(capture.lastPoint).toEqual({ x: 30, y: 40, t: 10 });
    });

    it('leaves the first pointer to finish its stroke undisturbed', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.begin(2, 300, 300, 5001);
      capture.move(1, 30, 40, 5010);
      capture.move(2, 310, 310, 5011);
      capture.cancel(2);
      capture.move(1, 50, 40, 5020);
      capture.end(2, 320, 320, 5021);
      expect(capture.end(1, 70, 40, 5030)).toEqual([
        { x: 10, y: 20, t: 0 },
        { x: 30, y: 40, t: 10 },
        { x: 50, y: 40, t: 20 },
        { x: 70, y: 40, t: 30 },
      ]);
    });

    it('may draw once the first pointer has been released', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.begin(2, 300, 300, 5001);
      capture.end(1, 50, 60, 5010);
      expect(capture.begin(2, 300, 300, 5020)).toBe(true);
      expect(capture.end(2, 340, 300, 5030)).toEqual([
        { x: 300, y: 300, t: 0 },
        { x: 340, y: 300, t: 10 },
      ]);
    });
  });

  describe('taps', () => {
    it('makes no stroke from a press and release in the same place', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 100, 100, 0);
      expect(capture.end(1, 100, 100, 80)).toBeNull();
    });

    it('makes no stroke when the pointer travels just under the threshold', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 100, 100, 0);
      expect(capture.end(1, 102.99, 100, 80)).toBeNull();
    });

    it('makes no stroke when several small moves add up to just under the threshold', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 100, 100, 0);
      capture.move(1, 101, 100, 10);
      capture.move(1, 101, 101, 20);
      expect(capture.end(1, 101, 101.99, 30)).toBeNull();
    });

    it('makes a stroke when the pointer travels exactly the threshold', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 100, 100, 0);
      expect(capture.end(1, 103, 100, 80)).toEqual([
        { x: 100, y: 100, t: 0 },
        { x: 103, y: 100, t: 80 },
      ]);
    });

    it('makes a stroke when the pointer travels exactly the threshold going up and left', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 100, 100, 0);
      capture.move(1, 99, 100, 10);
      expect(capture.end(1, 99, 98, 20)).toEqual([
        { x: 100, y: 100, t: 0 },
        { x: 99, y: 100, t: 10 },
        { x: 99, y: 98, t: 20 },
      ]);
    });

    it('measures a diagonal move by its length, not by its x and y distances added up', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 100, 100, 0);
      // 2 across and 2 down is about 2.83 along the diagonal.
      expect(capture.end(1, 102, 102, 10)).toBeNull();
      capture.begin(1, 100, 100, 0);
      // 2.5 across and 2.5 down is about 3.54.
      expect(capture.end(1, 102.5, 102.5, 10)).toHaveLength(2);
    });

    it('counts the whole path travelled, not the distance between press and release', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 100, 100, 0);
      capture.move(1, 101.5, 100, 10);
      expect(capture.end(1, 100, 100, 20)).toEqual([
        { x: 100, y: 100, t: 0 },
        { x: 101.5, y: 100, t: 10 },
        { x: 100, y: 100, t: 20 },
      ]);
    });

    it('treats a back-and-forth that adds up to less than the threshold as a tap', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 100, 100, 0);
      capture.move(1, 101.4, 100, 10);
      expect(capture.end(1, 100, 100, 20)).toBeNull();
    });
  });

  describe('cancel', () => {
    it('discards the stroke in progress and says so', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.move(1, 50, 60, 5010);
      expect(capture.cancel(1)).toBe(true);
      expect(capture.end(1, 90, 90, 5020)).toBeNull();
    });

    it('returns false the second time', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.cancel(1);
      expect(capture.cancel(1)).toBe(false);
    });

    it('ignores moves that arrive after it', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.cancel(1);
      expect(capture.move(1, 50, 60, 5010)).toBe(false);
      expect(capture.lastPoint).toBeNull();
    });
  });

  describe('drawing again', () => {
    it('starts the next stroke clean after a finished stroke', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.move(1, 50, 60, 5010);
      capture.end(1, 90, 90, 5020);

      expect(capture.begin(1, 200, 200, 9000)).toBe(true);
      expect(capture.lastPoint).toEqual({ x: 200, y: 200, t: 0 });
      expect(capture.end(1, 240, 200, 9015)).toEqual([
        { x: 200, y: 200, t: 0 },
        { x: 240, y: 200, t: 15 },
      ]);
    });

    it('starts the next stroke clean after a tap', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.move(1, 12, 20, 5005);
      expect(capture.end(1, 12, 20, 5010)).toBeNull();

      expect(capture.begin(2, 200, 200, 9000)).toBe(true);
      expect(capture.end(2, 240, 200, 9015)).toEqual([
        { x: 200, y: 200, t: 0 },
        { x: 240, y: 200, t: 15 },
      ]);
    });

    it('starts the next stroke clean after a cancel', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.move(1, 50, 60, 5010);
      capture.cancel(1);

      expect(capture.begin(3, 200, 200, 9000)).toBe(true);
      expect(capture.end(3, 240, 200, 9015)).toEqual([
        { x: 200, y: 200, t: 0 },
        { x: 240, y: 200, t: 15 },
      ]);
    });

    it('does not count the travel of an earlier tap or cancelled stroke towards the next', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 100, 100, 0);
      expect(capture.end(1, 102, 100, 10)).toBeNull();
      capture.begin(1, 100, 100, 20);
      capture.move(1, 150, 100, 25);
      capture.cancel(1);
      capture.begin(1, 100, 100, 30);
      expect(capture.end(1, 102, 100, 40)).toBeNull();
    });

    it('does not change a finished stroke when later strokes are drawn', () => {
      const capture = new StrokeCapture();
      capture.begin(1, 10, 20, 5000);
      capture.move(1, 50, 60, 5010);
      const first = capture.end(1, 90, 90, 5020);
      const copy = structuredClone(first);

      capture.begin(1, 200, 200, 9000);
      capture.move(1, 220, 200, 9010);
      const second = capture.end(1, 240, 200, 9015);
      capture.begin(1, 300, 300, 9500);
      capture.move(1, 320, 300, 9510);
      capture.cancel(1);

      expect(first).toEqual(copy);
      expect(first).toEqual([
        { x: 10, y: 20, t: 0 },
        { x: 50, y: 60, t: 10 },
        { x: 90, y: 90, t: 20 },
      ]);
      expect(second).not.toBe(first);
      expect(second).toHaveLength(3);
    });
  });
});
