// Exact figures, drawn with a ruler and compasses: a point every two pixels or so and no
// wobble. The recognition tests use them where a number has to come out exactly.

import type { Vec } from '../../src/core/geometry';

const radians = (degrees: number): number => (degrees * Math.PI) / 180;

/** Points along a polyline, with every vertex included. */
export function along(vertices: readonly Vec[], step = 2): Vec[] {
  const points: Vec[] = [];
  for (let i = 1; i < vertices.length; i++) {
    const a = vertices[i - 1]!;
    const b = vertices[i]!;
    const count = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let k = 0; k < count; k++) {
      points.push({ x: a.x + ((b.x - a.x) * k) / count, y: a.y + ((b.y - a.y) * k) / count });
    }
  }
  points.push(vertices[vertices.length - 1]!);
  return points;
}

/** The outline of a polygon: from its first corner through the others and back to the first. */
export function closed(corners: readonly Vec[]): Vec[] {
  return along([...corners, corners[0]!]);
}

export interface PolygonOptions {
  /** Distance of the corners from the middle. Default 60. */
  radius?: number;
  /** The angle of the first corner, in degrees clockwise from "to the right". Default -90: at the top. */
  phase?: number;
  /** Stretches the polygon sideways by this factor. Default 1. */
  stretch?: number;
  /** The middle. Default (200, 200). */
  center?: Vec;
}

/** The corners of a regular polygon, clockwise on screen. */
export function regularPolygon(sides: number, options: PolygonOptions = {}): Vec[] {
  const { radius = 60, phase = -90, stretch = 1, center = { x: 200, y: 200 } } = options;
  return Array.from({ length: sides }, (_, i) => {
    const angle = radians(phase + (360 * i) / sides);
    return {
      x: center.x + stretch * radius * Math.cos(angle),
      y: center.y + radius * Math.sin(angle),
    };
  });
}

/**
 * The corners of a hexagon as Mermaid draws it in a box: points to the left and right, and the
 * other four corners set in from the corners of the box by `inset` (default: a quarter of the
 * height, and no more than a quarter of the width).
 */
export function flatHexagon(
  x: number,
  y: number,
  width: number,
  height: number,
  inset = Math.min(height / 4, width / 4),
): Vec[] {
  return [
    { x: x + inset, y },
    { x: x + width - inset, y },
    { x: x + width, y: y + height / 2 },
    { x: x + width - inset, y: y + height },
    { x: x + inset, y: y + height },
    { x, y: y + height / 2 },
  ];
}

/** The points turned about `pivot` by `degrees` (positive is clockwise on screen). */
export function turnedAbout(points: readonly Vec[], pivot: Vec, degrees: number): Vec[] {
  const cos = Math.cos(radians(degrees));
  const sin = Math.sin(radians(degrees));
  return points.map((point) => ({
    x: pivot.x + (point.x - pivot.x) * cos - (point.y - pivot.y) * sin,
    y: pivot.y + (point.x - pivot.x) * sin + (point.y - pivot.y) * cos,
  }));
}

/** An ellipse about (200, 200), one point per degree, closed. */
export function ellipseOutline(radiusX: number, radiusY: number): Vec[] {
  return Array.from({ length: 361 }, (_, i) => ({
    x: 200 + radiusX * Math.cos(radians(i)),
    y: 200 + radiusY * Math.sin(radians(i)),
  }));
}

/** A rectangle with its top-left corner at (100, 100) and quarter-circle corners, closed. */
export function roundedOutline(width: number, height: number, radius: number): Vec[] {
  const points: Vec[] = [];
  const arc = (centerX: number, centerY: number, from: number): void => {
    for (let i = 0; i <= 18; i++) {
      const angle = radians(from + i * 5);
      points.push({
        x: centerX + radius * Math.cos(angle),
        y: centerY + radius * Math.sin(angle),
      });
    }
  };
  arc(100 + width - radius, 100 + radius, -90);
  arc(100 + width - radius, 100 + height - radius, 0);
  arc(100 + radius, 100 + height - radius, 90);
  arc(100 + radius, 100 + radius, 180);
  points.push(points[0]!);
  return along(points);
}

export interface UnevenSides {
  /** How far the middle of each side is pushed outwards (a parabola), in pixels. Negative: inwards. */
  bow?: number;
  /** The height of a ripple of five waves along each side, in pixels. */
  ripple?: number;
}

/**
 * The outline of a polygon whose sides are not straight: each bows by `bow` pixels in its
 * middle, and ripples by `ripple` pixels to both sides. The corners stay where they are.
 */
export function unevenPolygon(corners: readonly Vec[], sides: UnevenSides): Vec[] {
  const { bow = 0, ripple = 0 } = sides;
  let middleX = 0;
  let middleY = 0;
  for (const corner of corners) {
    middleX += corner.x / corners.length;
    middleY += corner.y / corners.length;
  }
  const points: Vec[] = [];
  corners.forEach((a, index) => {
    const b = corners[(index + 1) % corners.length]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const count = Math.round(length / 2);
    let normalX = (b.y - a.y) / length;
    let normalY = -(b.x - a.x) / length;
    const outwards = normalX * ((a.x + b.x) / 2 - middleX) + normalY * ((a.y + b.y) / 2 - middleY);
    if (outwards < 0) {
      normalX = -normalX;
      normalY = -normalY;
    }
    for (let k = 0; k < count; k++) {
      const t = k / count;
      const offset = bow * 4 * t * (1 - t) + ripple * Math.sin(2 * Math.PI * 5 * t);
      points.push({
        x: a.x + (b.x - a.x) * t + normalX * offset,
        y: a.y + (b.y - a.y) * t + normalY * offset,
      });
    }
  });
  points.push(points[0]!);
  return points;
}
