import type { Vec } from './point';

/** An axis-aligned rectangle. */
export interface Bounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The smallest rectangle containing every point. An empty list gives an empty rectangle at the origin. */
export function boundsOf(points: readonly Vec[]): Bounds {
  const first = points[0];
  if (first === undefined) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  let minX = first.x;
  let maxX = first.x;
  let minY = first.y;
  let maxY = first.y;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** The rectangle enlarged by `margin` on every side. */
export function grow(bounds: Bounds, margin: number): Bounds {
  return {
    x: bounds.x - margin,
    y: bounds.y - margin,
    width: bounds.width + 2 * margin,
    height: bounds.height + 2 * margin,
  };
}

/** Whether the point lies inside the rectangle or on its edge. */
export function contains(bounds: Bounds, p: Vec): boolean {
  return (
    p.x >= bounds.x &&
    p.x <= bounds.x + bounds.width &&
    p.y >= bounds.y &&
    p.y <= bounds.y + bounds.height
  );
}

/** The middle of the rectangle. */
export function center(bounds: Bounds): Vec {
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

/** The area of the rectangle. */
export function area(bounds: Bounds): number {
  return bounds.width * bounds.height;
}

/** The length of the rectangle's diagonal. */
export function diagonal(bounds: Bounds): number {
  return Math.hypot(bounds.width, bounds.height);
}

/** Distance from the point to the rectangle; zero when the point is inside or on the edge. */
export function distanceToBounds(bounds: Bounds, p: Vec): number {
  const dx = Math.max(bounds.x - p.x, 0, p.x - (bounds.x + bounds.width));
  const dy = Math.max(bounds.y - p.y, 0, p.y - (bounds.y + bounds.height));
  return Math.hypot(dx, dy);
}
