import { describe, expect, it } from 'vitest';
import {
  distanceToPath,
  pathLength,
  resample,
  simplify,
  turnAngle,
} from '../../../src/core/geometry';

const corner = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
];

describe('pathLength', () => {
  it('adds up the segments', () => {
    expect(pathLength(corner)).toBe(20);
  });

  it('is zero for fewer than two points', () => {
    expect(pathLength([])).toBe(0);
    expect(pathLength([{ x: 5, y: 5 }])).toBe(0);
  });
});

describe('resample', () => {
  it('spaces points evenly from the first point to the last', () => {
    expect(resample(corner, 5)).toEqual([
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 5 },
      { x: 10, y: 10 },
    ]);
  });

  it('can place several points on one segment', () => {
    expect(
      resample(
        [
          { x: 0, y: 0 },
          { x: 9, y: 0 },
        ],
        4,
      ),
    ).toEqual([
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 6, y: 0 },
      { x: 9, y: 0 },
    ]);
  });

  it('can skip short segments', () => {
    const result = resample(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0 },
        { x: 3, y: 0 },
        { x: 12, y: 0 },
      ],
      3,
    );
    expect(result).toEqual([
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 12, y: 0 },
    ]);
  });

  it('copes with repeated points', () => {
    const result = resample(
      [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 4, y: 0 },
      ],
      3,
    );
    expect(result).toEqual([
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 4, y: 0 },
    ]);
  });

  it('returns copies of the only place for a path with no length', () => {
    expect(resample([{ x: 2, y: 3 }], 3)).toEqual([
      { x: 2, y: 3 },
      { x: 2, y: 3 },
      { x: 2, y: 3 },
    ]);
    expect(
      resample(
        [
          { x: 2, y: 3 },
          { x: 2, y: 3 },
        ],
        2,
      ),
    ).toEqual([
      { x: 2, y: 3 },
      { x: 2, y: 3 },
    ]);
  });

  it('returns one point when one is asked for', () => {
    expect(resample(corner, 1)).toEqual([{ x: 0, y: 0 }]);
  });

  it('returns nothing for no points or a count below one', () => {
    expect(resample([], 4)).toEqual([]);
    expect(resample(corner, 0)).toEqual([]);
  });

  it('always returns exactly the number of points asked for', () => {
    const wobbly = [
      { x: 0, y: 0 },
      { x: 0.1, y: 0.2 },
      { x: 7.3, y: 1.9 },
      { x: 7.4, y: 9.1 },
    ];
    for (const count of [2, 3, 7, 64]) {
      const result = resample(wobbly, count);
      expect(result).toHaveLength(count);
      expect(result[0]).toEqual({ x: 0, y: 0 });
      expect(result[count - 1]).toEqual({ x: 7.4, y: 9.1 });
    }
  });
});

describe('turnAngle', () => {
  it('is zero when going straight on', () => {
    expect(turnAngle({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 5, y: 0 })).toBe(0);
  });

  it('is 90 for a right-angle turn either way', () => {
    expect(turnAngle({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 3 })).toBeCloseTo(90, 10);
    expect(turnAngle({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: -3 })).toBeCloseTo(90, 10);
  });

  it('is 180 for a full reversal', () => {
    expect(turnAngle({ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(180, 10);
  });

  it('is 135 for a sharp turn back', () => {
    expect(turnAngle({ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 1 })).toBeCloseTo(135, 10);
  });

  it('is zero when a leg has no length', () => {
    expect(turnAngle({ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 5, y: 0 })).toBe(0);
    expect(turnAngle({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 1 })).toBe(0);
  });
});

describe('simplify', () => {
  it('removes points that lie within the tolerance of the line', () => {
    const wobbly = [
      { x: 0, y: 0 },
      { x: 5, y: 0.4 },
      { x: 10, y: -0.3 },
      { x: 15, y: 0.2 },
      { x: 20, y: 0 },
    ];
    expect(simplify(wobbly, 1)).toEqual([
      { x: 0, y: 0 },
      { x: 20, y: 0 },
    ]);
  });

  it('keeps corners that stick out further than the tolerance', () => {
    const bent = [
      { x: 0, y: 0 },
      { x: 5, y: 0.2 },
      { x: 10, y: 0 },
      { x: 10.2, y: 5 },
      { x: 10, y: 10 },
    ];
    expect(simplify(bent, 1)).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]);
  });

  it('drops a point exactly at the tolerance and keeps one just beyond it', () => {
    const bump = (height: number) => [
      { x: 0, y: 0 },
      { x: 5, y: height },
      { x: 10, y: 0 },
    ];
    expect(simplify(bump(2), 2)).toHaveLength(2);
    expect(simplify(bump(2.01), 2)).toHaveLength(3);
  });

  it('keeps several corners in their original order', () => {
    const zigzag = [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 20, y: 0 },
      { x: 30, y: 10 },
      { x: 40, y: 0 },
    ];
    expect(simplify(zigzag, 1)).toEqual(zigzag);
  });

  it('measures distance to the segment, not to the endless line', () => {
    // The middle point doubles back past the start; it is far from the segment.
    const hook = [
      { x: 0, y: 0 },
      { x: -8, y: 0 },
      { x: 10, y: 0 },
    ];
    expect(simplify(hook, 1)).toEqual(hook);
  });

  it('handles a path whose ends coincide', () => {
    const loop = [
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 0, y: 0 },
    ];
    expect(simplify(loop, 1)).toEqual(loop);
  });

  it('returns copies of short paths unchanged', () => {
    const two = [
      { x: 1, y: 1 },
      { x: 2, y: 2 },
    ];
    const result = simplify(two, 5);
    expect(result).toEqual(two);
    expect(result[0]).not.toBe(two[0]);
    expect(simplify([], 5)).toEqual([]);
  });
});

describe('distanceToPath', () => {
  it('is the distance to the nearest place on any segment', () => {
    expect(distanceToPath({ x: 5, y: 3 }, corner)).toBe(3);
    expect(distanceToPath({ x: 13, y: 6 }, corner)).toBe(3);
  });

  it('is the distance to an end when beyond it', () => {
    expect(distanceToPath({ x: -4, y: 3 }, corner)).toBe(5);
    expect(distanceToPath({ x: 13, y: 14 }, corner)).toBe(5);
  });

  it('works for a single point and for no points', () => {
    expect(distanceToPath({ x: 3, y: 4 }, [{ x: 0, y: 0 }])).toBe(5);
    expect(distanceToPath({ x: 3, y: 4 }, [])).toBe(Infinity);
  });
});
