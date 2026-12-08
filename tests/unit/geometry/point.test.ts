import { describe, expect, it } from 'vitest';
import { distance, rotateAround } from '../../../src/core/geometry';

describe('distance', () => {
  it('is the straight-line distance', () => {
    expect(distance({ x: 1, y: 2 }, { x: 4, y: 6 })).toBe(5);
    expect(distance({ x: 4, y: 6 }, { x: 1, y: 2 })).toBe(5);
  });

  it('is zero for the same point', () => {
    expect(distance({ x: 3, y: 3 }, { x: 3, y: 3 })).toBe(0);
  });
});

describe('rotateAround', () => {
  it('turns a point a quarter turn about an origin', () => {
    const turned = rotateAround({ x: 3, y: 1 }, { x: 1, y: 1 }, Math.PI / 2);
    expect(turned.x).toBeCloseTo(1, 10);
    expect(turned.y).toBeCloseTo(3, 10);
  });

  it('turns the other way for a negative angle', () => {
    const turned = rotateAround({ x: 1, y: 4 }, { x: 1, y: 1 }, -Math.PI / 2);
    expect(turned.x).toBeCloseTo(4, 10);
    expect(turned.y).toBeCloseTo(1, 10);
  });

  it('leaves the origin where it is', () => {
    expect(rotateAround({ x: 5, y: 7 }, { x: 5, y: 7 }, 1.234)).toEqual({ x: 5, y: 7 });
  });
});
