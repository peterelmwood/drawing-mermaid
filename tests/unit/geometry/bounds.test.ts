import { describe, expect, it } from 'vitest';
import {
  area,
  boundsOf,
  center,
  contains,
  diagonal,
  distanceToBounds,
  grow,
} from '../../../src/core/geometry';

const box = { x: 10, y: 20, width: 30, height: 40 };

describe('boundsOf', () => {
  it('is the smallest rectangle around the points', () => {
    expect(
      boundsOf([
        { x: 5, y: 9 },
        { x: -2, y: 4 },
        { x: 7, y: 1 },
        { x: 0, y: 12 },
      ]),
    ).toEqual({ x: -2, y: 1, width: 9, height: 11 });
  });

  it('finds extremes wherever they are in the list', () => {
    expect(
      boundsOf([
        { x: 9, y: 9 },
        { x: 1, y: 1 },
      ]),
    ).toEqual({ x: 1, y: 1, width: 8, height: 8 });
    expect(
      boundsOf([
        { x: 1, y: 1 },
        { x: 9, y: 9 },
      ]),
    ).toEqual({ x: 1, y: 1, width: 8, height: 8 });
  });

  it('is a zero-size rectangle at a single point', () => {
    expect(boundsOf([{ x: 3, y: 4 }])).toEqual({ x: 3, y: 4, width: 0, height: 0 });
  });

  it('is an empty rectangle at the origin for no points', () => {
    expect(boundsOf([])).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});

describe('grow', () => {
  it('adds the margin on every side', () => {
    expect(grow(box, 5)).toEqual({ x: 5, y: 15, width: 40, height: 50 });
  });
});

describe('contains', () => {
  it('includes the inside and the edges', () => {
    expect(contains(box, { x: 25, y: 40 })).toBe(true);
    expect(contains(box, { x: 10, y: 20 })).toBe(true);
    expect(contains(box, { x: 40, y: 60 })).toBe(true);
  });

  it('excludes points just outside each side', () => {
    expect(contains(box, { x: 9.9, y: 40 })).toBe(false);
    expect(contains(box, { x: 40.1, y: 40 })).toBe(false);
    expect(contains(box, { x: 25, y: 19.9 })).toBe(false);
    expect(contains(box, { x: 25, y: 60.1 })).toBe(false);
  });
});

describe('center and diagonal', () => {
  it('finds the middle', () => {
    expect(center(box)).toEqual({ x: 25, y: 40 });
  });

  it('measures the diagonal', () => {
    expect(diagonal(box)).toBe(50);
  });
});

describe('distanceToBounds', () => {
  it('is zero inside and on the edge', () => {
    expect(distanceToBounds(box, { x: 25, y: 40 })).toBe(0);
    expect(distanceToBounds(box, { x: 10, y: 60 })).toBe(0);
  });

  it('is the gap to the nearest side', () => {
    expect(distanceToBounds(box, { x: 4, y: 40 })).toBe(6);
    expect(distanceToBounds(box, { x: 47, y: 40 })).toBe(7);
    expect(distanceToBounds(box, { x: 25, y: 12 })).toBe(8);
    expect(distanceToBounds(box, { x: 25, y: 69 })).toBe(9);
  });

  it('is the distance to the nearest corner when diagonal to the box', () => {
    expect(distanceToBounds(box, { x: 7, y: 16 })).toBe(5);
    expect(distanceToBounds(box, { x: 43, y: 64 })).toBe(5);
  });
});

describe('area', () => {
  it('is the width times the height', () => {
    expect(area(box)).toBe(1200);
    expect(area({ x: -5, y: -5, width: 2, height: 7 })).toBe(14);
  });

  it('is zero for a rectangle with no width or no height', () => {
    expect(area({ x: 1, y: 2, width: 0, height: 9 })).toBe(0);
    expect(area({ x: 1, y: 2, width: 9, height: 0 })).toBe(0);
  });
});
