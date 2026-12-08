import { describe, expect, it } from 'vitest';
import { distance, turnAngle, type Vec } from '../../../src/core/geometry';
import { findShaft, isSeparateHead, measureHead } from '../../../src/core/recognition/arrowheads';
import {
  HEAD_RADIUS_PX,
  HEAD_RADIUS_RATIO,
  HEAD_TURN_DEGREES,
  SEPARATE_HEAD_CENTER_PX,
  SEPARATE_HEAD_MAX_LENGTH_PX,
  SEPARATE_HEAD_MAX_LENGTH_RATIO,
  SEPARATE_HEAD_TOUCH_PX,
} from '../../../src/core/recognition/thresholds';
import { createRng, sketchArrow, sketchLine } from '../../support/sketch';

/** Positions from coordinate pairs. */
const path = (...coords: readonly (readonly [number, number])[]): Vec[] =>
  coords.map(([x, y]) => ({ x, y }));

/** Whether the stroke through `points` is a separate arrowhead for a line end at `tip`. */
const isHead = (points: readonly Vec[], tip: Vec, lineLength: number): boolean =>
  isSeparateHead(measureHead(points), tip, lineLength);

/** The end of a leg of the given length that leaves `from` after turning by `turn` degrees from heading right. */
function legAfterTurn(from: Vec, turn: number, length: number): Vec {
  const angle = (turn * Math.PI) / 180;
  return { x: from.x + length * Math.cos(angle), y: from.y + length * Math.sin(angle) };
}

describe('findShaft', () => {
  describe('a line without arrowheads', () => {
    it('is its two ends', () => {
      expect(findShaft(path([0, 0], [100, 0]))).toEqual({
        path: path([0, 0], [100, 0]),
        headAtStart: false,
        headAtEnd: false,
      });
    });

    it('drops points that are not corners, and the timing of the points', () => {
      const wobbly = [
        { x: 0, y: 0, t: 0 },
        { x: 30, y: 2, t: 10 },
        { x: 60, y: -2, t: 20 },
        { x: 100, y: 0, t: 30 },
      ];
      expect(findShaft(wobbly)).toEqual({
        path: path([0, 0], [100, 0]),
        headAtStart: false,
        headAtEnd: false,
      });
    });

    it('keeps the corner of a line that bends at a right angle', () => {
      expect(findShaft(path([0, 0], [100, 0], [100, 100]))).toEqual({
        path: path([0, 0], [100, 0], [100, 100]),
        headAtStart: false,
        headAtEnd: false,
      });
    });

    it('does not take a short leg after a right-angle bend for a head', () => {
      expect(findShaft(path([0, 0], [100, 0], [100, 20]))).toEqual({
        path: path([0, 0], [100, 0], [100, 20]),
        headAtStart: false,
        headAtEnd: false,
      });
      expect(findShaft(path([0, 20], [0, 0], [100, 0]))).toEqual({
        path: path([0, 20], [0, 0], [100, 0]),
        headAtStart: false,
        headAtEnd: false,
      });
    });

    it('does not take a V on its own for a line with a head', () => {
      // Each arm is as long as the other, so neither stays within half the other's length.
      expect(findShaft(path([0, 0], [20, 10], [0, 20]))).toEqual({
        path: path([0, 0], [20, 10], [0, 20]),
        headAtStart: false,
        headAtEnd: false,
      });
    });

    it('does not take a zigzag that carries on after a sharp turn for a head', () => {
      expect(findShaft(path([0, 0], [100, 0], [80, 10], [180, 20]))).toEqual({
        path: path([0, 0], [100, 0], [80, 10], [180, 20]),
        headAtStart: false,
        headAtEnd: false,
      });
    });
  });

  describe('a head at the end', () => {
    it('is found when drawn as a V without lifting', () => {
      expect(findShaft(path([0, 0], [100, 0], [88, -8], [100, 0], [88, 8]))).toEqual({
        path: path([0, 0], [100, 0]),
        headAtStart: false,
        headAtEnd: true,
      });
    });

    it('is found when drawn as a single barb', () => {
      expect(findShaft(path([0, 0], [100, 0], [88, -8]))).toEqual({
        path: path([0, 0], [100, 0]),
        headAtStart: false,
        headAtEnd: true,
      });
    });

    it('leaves the corners of a bent line in the path', () => {
      expect(
        findShaft(path([0, 0], [100, 0], [100, 100], [92, 88], [100, 100], [108, 88])),
      ).toEqual({
        path: path([0, 0], [100, 0], [100, 100]),
        headAtStart: false,
        headAtEnd: true,
      });
    });

    it('is not found when only the last point of the stroke strays', () => {
      expect(findShaft(path([0, 0], [100, 0], [88, -8], [150, -100]))).toEqual({
        path: path([0, 0], [100, 0], [88, -8], [150, -100]),
        headAtStart: false,
        headAtEnd: false,
      });
    });
  });

  describe('a head at the start', () => {
    it('is found when drawn as a V without lifting', () => {
      expect(findShaft(path([12, -8], [0, 0], [12, 8], [0, 0], [100, 0]))).toEqual({
        path: path([0, 0], [100, 0]),
        headAtStart: true,
        headAtEnd: false,
      });
    });

    it('is found when drawn as a single barb', () => {
      expect(findShaft(path([12, 8], [0, 0], [100, 0]))).toEqual({
        path: path([0, 0], [100, 0]),
        headAtStart: true,
        headAtEnd: false,
      });
    });

    it('is not found when the point just before the tip strays', () => {
      expect(findShaft(path([10, 5], [60, 45], [0, 0], [100, 0]))).toEqual({
        path: path([10, 5], [60, 45], [0, 0], [100, 0]),
        headAtStart: false,
        headAtEnd: false,
      });
    });

    it('is not found when the first point of the stroke strays', () => {
      expect(findShaft(path([50, -100], [12, -8], [0, 0], [100, 0]))).toEqual({
        path: path([50, -100], [12, -8], [0, 0], [100, 0]),
        headAtStart: false,
        headAtEnd: false,
      });
    });
  });

  describe('heads at both ends', () => {
    it('are found on a straight line', () => {
      expect(
        findShaft(path([12, -8], [0, 0], [12, 8], [0, 0], [100, 0], [88, -8], [100, 0], [88, 8])),
      ).toEqual({
        path: path([0, 0], [100, 0]),
        headAtStart: true,
        headAtEnd: true,
      });
    });

    it('are found on a bent line, whose path runs from the start tip to the end tip', () => {
      expect(
        findShaft(
          path(
            [12, -8],
            [0, 0],
            [12, 8],
            [0, 0],
            [100, 0],
            [100, 100],
            [92, 88],
            [100, 100],
            [108, 88],
          ),
        ),
      ).toEqual({
        path: path([0, 0], [100, 0], [100, 100]),
        headAtStart: true,
        headAtEnd: true,
      });
    });
  });

  describe('how sharp the turn must be', () => {
    const tip: Vec = { x: 100, y: 0 };
    const start: Vec = { x: 0, y: 0 };

    it('is a head when the turn is a little more than the limit', () => {
      const barb = legAfterTurn(tip, HEAD_TURN_DEGREES + 1, 20);
      expect(turnAngle(start, tip, barb)).toBeCloseTo(101, 9);
      expect(findShaft([start, tip, barb])).toEqual({
        path: [start, tip],
        headAtStart: false,
        headAtEnd: true,
      });
    });

    it('is not a head when the turn is a little less than the limit', () => {
      const leg = legAfterTurn(tip, HEAD_TURN_DEGREES - 1, 20);
      expect(turnAngle(start, tip, leg)).toBeCloseTo(99, 9);
      expect(findShaft([start, tip, leg])).toEqual({
        path: [start, tip, leg],
        headAtStart: false,
        headAtEnd: false,
      });
    });

    it('applies the same limit at the start', () => {
      // The same strokes drawn from the other end.
      const barb = legAfterTurn(tip, HEAD_TURN_DEGREES + 1, 20);
      const leg = legAfterTurn(tip, HEAD_TURN_DEGREES - 1, 20);
      expect(findShaft([barb, tip, start])).toEqual({
        path: [tip, start],
        headAtStart: true,
        headAtEnd: false,
      });
      expect(findShaft([leg, tip, start])).toEqual({
        path: [leg, tip, start],
        headAtStart: false,
        headAtEnd: false,
      });
    });
  });

  describe('how far a head may reach from the tip', () => {
    // On a 200 px line the limit is the fixed radius. The barbs here leave the tip at 3:4:5.
    const reach = (length: number): Vec => ({ x: 200 - 0.8 * length, y: 0.6 * length });

    it('is a head when the barb ends exactly at the radius', () => {
      const barb = reach(HEAD_RADIUS_PX);
      expect(distance(barb, { x: 200, y: 0 })).toBe(40);
      expect(findShaft([...path([0, 0], [200, 0]), barb])).toEqual({
        path: path([0, 0], [200, 0]),
        headAtStart: false,
        headAtEnd: true,
      });
    });

    it('is not a head when the barb strays just beyond the radius', () => {
      const leg = reach(HEAD_RADIUS_PX + 1);
      expect(findShaft([...path([0, 0], [200, 0]), leg])).toEqual({
        path: [...path([0, 0], [200, 0]), leg],
        headAtStart: false,
        headAtEnd: false,
      });
    });

    it('applies the same radius at the start', () => {
      const barb: Vec = { x: 0.8 * HEAD_RADIUS_PX, y: 0.6 * HEAD_RADIUS_PX };
      const leg: Vec = { x: 0.8 * (HEAD_RADIUS_PX + 1), y: 0.6 * (HEAD_RADIUS_PX + 1) };
      expect(findShaft([barb, ...path([0, 0], [200, 0])])).toEqual({
        path: path([0, 0], [200, 0]),
        headAtStart: true,
        headAtEnd: false,
      });
      expect(findShaft([leg, ...path([0, 0], [200, 0])])).toEqual({
        path: [leg, ...path([0, 0], [200, 0])],
        headAtStart: false,
        headAtEnd: false,
      });
    });

    describe('on a short line', () => {
      // On a 60 px line the limit is half the line: 30 px.
      const short = (length: number): Vec => ({ x: 60 - 0.8 * length, y: 0.6 * length });

      it('is a head when the barb ends exactly at half the length of the line', () => {
        const barb = short(HEAD_RADIUS_RATIO * 60);
        expect(distance(barb, { x: 60, y: 0 })).toBe(30);
        expect(findShaft([...path([0, 0], [60, 0]), barb])).toEqual({
          path: path([0, 0], [60, 0]),
          headAtStart: false,
          headAtEnd: true,
        });
      });

      it('is not a head when the barb strays just beyond half the length of the line', () => {
        const leg = short(HEAD_RADIUS_RATIO * 60 + 1);
        expect(findShaft([...path([0, 0], [60, 0]), leg])).toEqual({
          path: [...path([0, 0], [60, 0]), leg],
          headAtStart: false,
          headAtEnd: false,
        });
      });

      it('applies the same share at the start', () => {
        const barb: Vec = { x: 24, y: 18 };
        const leg: Vec = { x: 24.8, y: 18.6 };
        expect(findShaft([barb, ...path([0, 0], [60, 0])])).toEqual({
          path: path([0, 0], [60, 0]),
          headAtStart: true,
          headAtEnd: false,
        });
        expect(findShaft([leg, ...path([0, 0], [60, 0])])).toEqual({
          path: [leg, ...path([0, 0], [60, 0])],
          headAtStart: false,
          headAtEnd: false,
        });
      });

      it('measures the line along its bends, up to the tip', () => {
        // 30 px right and 30 px down is a 60 px line, so a 30 px barb is still a head.
        expect(findShaft(path([0, 0], [30, 0], [30, 30], [12, 6]))).toEqual({
          path: path([0, 0], [30, 0], [30, 30]),
          headAtStart: false,
          headAtEnd: true,
        });
        expect(findShaft(path([12, 6], [30, 30], [30, 0], [0, 0]))).toEqual({
          path: path([30, 30], [30, 0], [0, 0]),
          headAtStart: true,
          headAtEnd: false,
        });
      });

      it('measures the line between the two tips when there are heads at both ends', () => {
        // 30 px barbs on a 60 px line, at both ends.
        expect(findShaft(path([24, 18], [0, 0], [60, 0], [36, 18]))).toEqual({
          path: path([0, 0], [60, 0]),
          headAtStart: true,
          headAtEnd: true,
        });
        // A 35 px barb at the start is more than half the 60 px between the tips, however
        // long the head at the other end is.
        expect(findShaft(path([28, 21], [0, 0], [60, 0], [36, 18]))).toEqual({
          path: path([28, 21], [0, 0], [60, 0]),
          headAtStart: false,
          headAtEnd: true,
        });
      });
    });

    it('does not let a long line have a longer head', () => {
      const leg: Vec = { x: 200 - 36, y: 27 };
      expect(distance(leg, { x: 200, y: 0 })).toBe(45);
      expect(findShaft([...path([0, 0], [200, 0]), leg])).toEqual({
        path: [...path([0, 0], [200, 0]), leg],
        headAtStart: false,
        headAtEnd: false,
      });
    });
  });

  describe('simulated hand-drawn lines', () => {
    const from: Vec = { x: 120, y: 90 };
    const to: Vec = { x: 320, y: 150 };

    it.each([1, 2, 3, 4])('finds no head on a plain line (seed %i)', (seed) => {
      const [line] = sketchLine(createRng(seed), from, to);
      const shaft = findShaft(line!);
      expect([shaft.headAtStart, shaft.headAtEnd]).toEqual([false, false]);
      expect(distance(shaft.path[0]!, from)).toBeLessThan(5);
      expect(distance(shaft.path[shaft.path.length - 1]!, to)).toBeLessThan(5);
    });

    it.each([1, 2, 3, 4])('finds the head at the end of an arrow (seed %i)', (seed) => {
      const [arrow] = sketchArrow(createRng(seed), from, to);
      const shaft = findShaft(arrow!);
      expect([shaft.headAtStart, shaft.headAtEnd]).toEqual([false, true]);
      expect(distance(shaft.path[0]!, from)).toBeLessThan(5);
      expect(distance(shaft.path[shaft.path.length - 1]!, to)).toBeLessThan(5);
    });

    it.each([1, 2, 3, 4])('finds both heads of a two-way arrow (seed %i)', (seed) => {
      const [arrow] = sketchArrow(createRng(seed), from, to, { bothEnds: true });
      const shaft = findShaft(arrow!);
      expect([shaft.headAtStart, shaft.headAtEnd]).toEqual([true, true]);
      expect(distance(shaft.path[0]!, from)).toBeLessThan(5);
      expect(distance(shaft.path[shaft.path.length - 1]!, to)).toBeLessThan(5);
    });

    it('finds the head of a curved arrow', () => {
      const [arrow] = sketchArrow(createRng(5), from, to, { curve: 25 });
      const shaft = findShaft(arrow!);
      expect([shaft.headAtStart, shaft.headAtEnd]).toEqual([false, true]);
      expect(shaft.path.length).toBeGreaterThan(2);
      expect(distance(shaft.path[shaft.path.length - 1]!, to)).toBeLessThan(5);
    });
  });
});

describe('isSeparateHead', () => {
  const tip: Vec = { x: 300, y: 200 };
  /** A V whose point is on the tip and whose arms leave it at 3:4:5. */
  const vee = (arm: number, otherArm = arm): Vec[] => [
    { x: 300 - 0.8 * arm, y: 200 - 0.6 * arm },
    tip,
    { x: 300 - 0.8 * otherArm, y: 200 + 0.6 * otherArm },
  ];

  it('accepts a small V on the tip of a long line', () => {
    expect(isHead(vee(15), tip, 200)).toBe(true);
  });

  it('accepts a single barb that starts at the tip', () => {
    expect(isHead(path([300, 200], [288, 192]), tip, 200)).toBe(true);
  });

  it('accepts a stroke that crosses the tip between its ends', () => {
    expect(isHead(path([290, 190], [310, 210]), tip, 200)).toBe(true);
  });

  describe('its length', () => {
    it('may be exactly the longest allowed', () => {
      expect(isHead(vee(SEPARATE_HEAD_MAX_LENGTH_PX / 2), tip, 200)).toBe(true);
    });

    it('may not be a little more than the longest allowed', () => {
      expect(isHead(vee(30, 31), tip, 200)).toBe(false);
    });

    it('may be exactly half the length of a short line', () => {
      expect(isHead(vee((SEPARATE_HEAD_MAX_LENGTH_RATIO * 100) / 2), tip, 100)).toBe(true);
    });

    it('may not be a little more than half the length of a short line', () => {
      expect(isHead(vee(25), tip, 99)).toBe(false);
      expect(isHead(vee(30), tip, 100)).toBe(false);
    });

    it('is not allowed to grow with a very long line', () => {
      expect(isHead(vee(30, 31), tip, 1000)).toBe(false);
    });
  });

  describe('its middle', () => {
    // A level stroke to the right of the tip, 10 px away at its near end.
    it('may be exactly the allowed distance from the tip', () => {
      const head = path([310, 200], [310 + 2 * (SEPARATE_HEAD_CENTER_PX - 10), 200]);
      expect(head[1]).toEqual({ x: 350, y: 200 });
      expect(isHead(head, tip, 200)).toBe(true);
    });

    it('may not be a little farther from the tip', () => {
      expect(isHead(path([310, 200], [351, 200]), tip, 200)).toBe(false);
    });

    it('is the middle of its box, not the average of its points', () => {
      expect(isHead(path([310, 200], [311, 200], [312, 200], [351, 200]), tip, 200)).toBe(false);
      expect(isHead(path([310, 200], [350, 200], [349, 200], [348, 200]), tip, 200)).toBe(true);
    });
  });

  describe('its nearest point', () => {
    it('may be exactly the allowed distance from the tip', () => {
      expect(isHead(path([300 + SEPARATE_HEAD_TOUCH_PX, 200], [340, 200]), tip, 200)).toBe(true);
    });

    it('may not be a little farther from the tip', () => {
      expect(isHead(path([300 + SEPARATE_HEAD_TOUCH_PX + 0.5, 200], [340, 200]), tip, 200)).toBe(
        false,
      );
    });

    it('is measured to the stroke, not to its ends', () => {
      // Both ends are 20 px from the tip; the middle of the stroke is 12 px from it.
      expect(isHead(path([312, 184], [312, 216]), tip, 200)).toBe(true);
      expect(isHead(path([313, 184], [313, 216]), tip, 200)).toBe(false);
    });
  });

  it('refuses a stroke that is nowhere near the tip', () => {
    expect(isHead(path([500, 500], [510, 510]), tip, 200)).toBe(false);
  });
});
