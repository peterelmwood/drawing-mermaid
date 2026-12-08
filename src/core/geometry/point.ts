/** A position in canvas space (CSS pixels, origin at the top-left of the canvas). */
export interface Vec {
  readonly x: number;
  readonly y: number;
}

/** Straight-line distance between two positions. */
export function distance(a: Vec, b: Vec): number {
  // Not `Math.hypot`: this is called more than anything else, and the square root of the sum
  // of squares is several times faster. Canvas coordinates cannot overflow it.
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Rotates `p` around `origin` by `radians` (positive is clockwise on screen, where y grows downward). */
export function rotateAround(p: Vec, origin: Vec, radians: number): Vec {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = p.x - origin.x;
  const dy = p.y - origin.y;
  return { x: origin.x + dx * cos - dy * sin, y: origin.y + dx * sin + dy * cos };
}
