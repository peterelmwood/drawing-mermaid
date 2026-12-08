// A seeded simulator of hand drawing. It turns ideal shapes into strokes that wobble, tilt,
// stop short of closing or overshoot, and can be split across several strokes, so that
// recognition is tested against something closer to a hand than to a ruler.
//
// The same seed always gives the same strokes.

import type { Bounds, Vec } from '../../src/core/geometry';
import type { Point } from '../../src/core/model';

export type Rng = () => number;

/** A small deterministic random number generator (mulberry32). */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: Rng): number {
  const u = Math.max(rng(), 1e-12);
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export interface HandOptions {
  /** Standard deviation of the wobble, in pixels. Default 1. */
  jitter?: number;
  /** Rotation of the whole shape about its center, in degrees. Default 0. */
  tilt?: number;
  /** Positive: stop this many pixels short of closing. Negative: overshoot past the start. Default 0. */
  gap?: number;
  /** Distance between recorded points, in pixels. Default 4. */
  spacing?: number;
  /** How many strokes to draw a closed outline with. Default 1. */
  strokes?: number;
  /** Which corner (or, for an ellipse, which eighth) the outline starts at. Default 0. */
  start?: number;
  /** Drawing speed in pixels per millisecond. Default 0.5. */
  speed?: number;
}

export type RawStroke = Point[];

const round1 = (value: number): number => Math.round(value * 10) / 10;

/** Follows a polyline with a wobbling hand, recording a point every `spacing` pixels. */
export function trace(rng: Rng, vertices: readonly Vec[], options: HandOptions = {}): RawStroke {
  const jitter = options.jitter ?? 1;
  const spacing = options.spacing ?? 4;
  const speed = options.speed ?? 0.5;
  const ideal: Vec[] = [];
  let carry = 0;
  for (let i = 1; i < vertices.length; i++) {
    const a = vertices[i - 1]!;
    const b = vertices[i]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    let at = carry;
    while (at < length) {
      const ratio = at / length;
      ideal.push({ x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio });
      at += spacing;
    }
    carry = at - length;
  }
  const last = vertices[vertices.length - 1]!;
  ideal.push({ x: last.x, y: last.y });

  // Smooth (autoregressive) noise: a hand drifts, it does not vibrate.
  const smoothness = 0.8;
  const drive = Math.sqrt(1 - smoothness * smoothness) * jitter;
  let noiseX = gaussian(rng) * jitter;
  let noiseY = gaussian(rng) * jitter;
  return ideal.map((p, i) => {
    noiseX = smoothness * noiseX + drive * gaussian(rng);
    noiseY = smoothness * noiseY + drive * gaussian(rng);
    return {
      x: round1(p.x + noiseX),
      y: round1(p.y + noiseY),
      t: Math.round((i * spacing) / speed),
    };
  });
}

function rotate(vertices: readonly Vec[], origin: Vec, degrees: number): Vec[] {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return vertices.map((p) => ({
    x: origin.x + (p.x - origin.x) * cos - (p.y - origin.y) * sin,
    y: origin.y + (p.x - origin.x) * sin + (p.y - origin.y) * cos,
  }));
}

function lengthOf(vertices: readonly Vec[]): number {
  let total = 0;
  for (let i = 1; i < vertices.length; i++) {
    total += Math.hypot(vertices[i]!.x - vertices[i - 1]!.x, vertices[i]!.y - vertices[i - 1]!.y);
  }
  return total;
}

/** The part of a polyline between two distances along it. */
function slice(vertices: readonly Vec[], from: number, to: number): Vec[] {
  const result: Vec[] = [];
  let travelled = 0;
  for (let i = 1; i < vertices.length; i++) {
    const a = vertices[i - 1]!;
    const b = vertices[i]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const start = travelled;
    const end = travelled + length;
    const at = (d: number): Vec => {
      const ratio = length === 0 ? 0 : (d - start) / length;
      return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
    };
    if (end >= from && start <= to) {
      if (result.length === 0) result.push(at(Math.max(from, start)));
      result.push(at(Math.min(to, end)));
    }
    travelled = end;
  }
  return result;
}

/** Draws a closed outline given its ideal vertices (first vertex not repeated at the end). */
function sketchOutline(
  rng: Rng,
  corners: readonly Vec[],
  box: Bounds,
  options: HandOptions,
): RawStroke[] {
  const origin = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const start = (((options.start ?? 0) % corners.length) + corners.length) % corners.length;
  const ordered = [...corners.slice(start), ...corners.slice(0, start)];
  const tilted = rotate(ordered, origin, options.tilt ?? 0);
  const loop = [...tilted, tilted[0]!];
  const perimeter = lengthOf(loop);
  const gap = options.gap ?? 0;
  // Two laps, so that an overshoot can continue past the start.
  const twoLaps = [...loop, ...loop.slice(1)];
  const total = perimeter - gap;
  const count = options.strokes ?? 1;
  const strokes: RawStroke[] = [];
  for (let i = 0; i < count; i++) {
    const from = (total * i) / count;
    const to = (total * (i + 1)) / count;
    strokes.push(trace(rng, slice(twoLaps, from, to), options));
  }
  return strokes;
}

function arc(center: Vec, rx: number, ry: number, fromDeg: number, toDeg: number): Vec[] {
  const steps = Math.max(2, Math.ceil(Math.abs(toDeg - fromDeg) / 6));
  const points: Vec[] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    points.push({ x: center.x + rx * Math.cos(angle), y: center.y + ry * Math.sin(angle) });
  }
  return points;
}

/** A rectangle drawn clockwise. With `strokes: 4`, each side is its own stroke. */
export function sketchRectangle(rng: Rng, box: Bounds, options: HandOptions = {}): RawStroke[] {
  const corners = [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ];
  return sketchOutline(rng, corners, box, options);
}

/** A rectangle with rounded corners of the given radius. */
export function sketchRounded(
  rng: Rng,
  box: Bounds,
  radius: number,
  options: HandOptions = {},
): RawStroke[] {
  const r = Math.min(radius, box.width / 2, box.height / 2);
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const outline = [
    ...arc({ x: right - r, y: box.y + r }, r, r, -90, 0),
    ...arc({ x: right - r, y: bottom - r }, r, r, 0, 90),
    ...arc({ x: box.x + r, y: bottom - r }, r, r, 90, 180),
    ...arc({ x: box.x + r, y: box.y + r }, r, r, 180, 270),
  ];
  const perCorner = outline.length / 4;
  return sketchOutline(rng, outline, box, {
    ...options,
    start: Math.round((options.start ?? 0) * perCorner),
  });
}

/** A diamond whose points touch the middle of each side of the box. */
export function sketchDiamond(rng: Rng, box: Bounds, options: HandOptions = {}): RawStroke[] {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const corners = [
    { x: cx, y: box.y },
    { x: box.x + box.width, y: cy },
    { x: cx, y: box.y + box.height },
    { x: box.x, y: cy },
  ];
  return sketchOutline(rng, corners, box, options);
}

/** An ellipse filling the box; a circle when the box is square. */
export function sketchEllipse(rng: Rng, box: Bounds, options: HandOptions = {}): RawStroke[] {
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const outline = arc(center, box.width / 2, box.height / 2, 0, 354);
  return sketchOutline(rng, outline, box, {
    ...options,
    start: Math.round(((options.start ?? 0) * outline.length) / 8),
  });
}

export interface LineOptions extends HandOptions {
  /** How far the middle of the line bows sideways, in pixels. Default 0. */
  curve?: number;
}

function linePath(from: Vec, to: Vec, curve: number): Vec[] {
  if (curve === 0) {
    return [from, to];
  }
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const control = {
    x: (from.x + to.x) / 2 - ((to.y - from.y) / length) * curve * 2,
    y: (from.y + to.y) / 2 + ((to.x - from.x) / length) * curve * 2,
  };
  const points: Vec[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const u = 1 - t;
    points.push({
      x: u * u * from.x + 2 * u * t * control.x + t * t * to.x,
      y: u * u * from.y + 2 * u * t * control.y + t * t * to.y,
    });
  }
  return points;
}

/** A plain line from one place to another. */
export function sketchLine(rng: Rng, from: Vec, to: Vec, options: LineOptions = {}): RawStroke[] {
  return [trace(rng, linePath(from, to, options.curve ?? 0), options)];
}

export interface ArrowOptions extends LineOptions {
  /**
   * How the arrowhead is drawn: `same` continues the line's stroke; `separate` is one extra
   * stroke shaped like a V; `separate-two` is two extra strokes, one per barb. Default `same`.
   */
  head?: 'same' | 'separate' | 'separate-two';
  /** Also put a head at the start. Default false. */
  bothEnds?: boolean;
  /** Length of each barb, in pixels. Default 16. */
  headSize?: number;
}

function barbs(tip: Vec, towards: Vec, size: number): [Vec, Vec] {
  const angle = Math.atan2(towards.y - tip.y, towards.x - tip.x);
  const spread = (28 * Math.PI) / 180;
  return [
    { x: tip.x + size * Math.cos(angle + spread), y: tip.y + size * Math.sin(angle + spread) },
    { x: tip.x + size * Math.cos(angle - spread), y: tip.y + size * Math.sin(angle - spread) },
  ];
}

/** A line with an arrowhead at its end, and optionally at its start too. */
export function sketchArrow(rng: Rng, from: Vec, to: Vec, options: ArrowOptions = {}): RawStroke[] {
  const head = options.head ?? 'same';
  const size = options.headSize ?? 16;
  const shaft = linePath(from, to, options.curve ?? 0);
  const [endA, endB] = barbs(to, shaft[shaft.length - 2]!, size);
  const [startA, startB] = barbs(from, shaft[1]!, size);
  const both = options.bothEnds === true;
  if (head === 'same') {
    const path = [...(both ? [startA, from, startB, from] : []), ...shaft, endA, to, endB];
    return [trace(rng, path, options)];
  }
  const strokes = [trace(rng, shaft, options)];
  const heads: [Vec, Vec, Vec][] = [[endA, to, endB]];
  if (both) heads.push([startA, from, startB]);
  for (const [a, tip, b] of heads) {
    if (head === 'separate') {
      strokes.push(trace(rng, [a, tip, b], options));
    } else {
      strokes.push(trace(rng, [tip, a], options), trace(rng, [tip, b], options));
    }
  }
  return strokes;
}

/** An open zigzag that is neither a shape nor a connection. */
export function sketchScribble(rng: Rng, center: Vec, size: number, options: HandOptions = {}) {
  const points: Vec[] = [];
  for (let i = 0; i < 7; i++) {
    points.push({
      x: center.x - size / 2 + (size * i) / 6,
      y: center.y + (i % 2 === 0 ? -1 : 1) * (size / 4) * (0.6 + 0.4 * rng()),
    });
  }
  return [trace(rng, points, options)];
}
