import { describe, expect, it } from 'vitest';
import {
  boundsOf,
  center,
  resample,
  rotateAround,
  type Bounds,
  type Vec,
} from '../../../src/core/geometry';
import {
  classifyExponent,
  deviationFrom,
  estimateTilt,
  fitExponent,
  fitShape,
  isClosed,
  windingTurns,
} from '../../../src/core/recognition/shape-fit';
import {
  CIRCLE_MAX_EXPONENT,
  CIRCLE_MIN_EXPONENT,
  CLOSURE_GAP_RATIO,
  DIAMOND_MAX_EXPONENT,
  EXPONENT_CANDIDATES,
  FIT_SAMPLES,
  HOPELESS_FIT_DEVIATION,
  MAX_FIT_DEVIATION,
  MAX_TILT_DEGREES,
  MIN_SHAPE_SIDE,
  RECTANGLE_MIN_EXPONENT,
  ROUNDED_MAX_EXPONENT,
  ROUNDED_MIN_EXPONENT,
} from '../../../src/core/recognition/thresholds';
import { box } from '../../support/builders';
import {
  createRng,
  sketchDiamond,
  sketchEllipse,
  sketchRectangle,
  sketchRounded,
  sketchScribble,
} from '../../support/sketch';

// --- Ideal outlines, drawn with a ruler: a point every two pixels or so. ---

const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const degrees = (angle: number): number => (angle * 180) / Math.PI;

/** Points along a polyline, with every vertex included. */
function along(vertices: readonly Vec[], step = 2): Vec[] {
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

function rectangle(b: Bounds): Vec[] {
  const right = b.x + b.width;
  const bottom = b.y + b.height;
  return along([
    { x: b.x, y: b.y },
    { x: right, y: b.y },
    { x: right, y: bottom },
    { x: b.x, y: bottom },
    { x: b.x, y: b.y },
  ]);
}

function diamond(b: Bounds): Vec[] {
  const middle = center(b);
  return along([
    { x: middle.x, y: b.y },
    { x: b.x + b.width, y: middle.y },
    { x: middle.x, y: b.y + b.height },
    { x: b.x, y: middle.y },
    { x: middle.x, y: b.y },
  ]);
}

/** The curve `|u|^p + |v|^p = 1` filling the box, gone around `turns` times. */
function superellipse(b: Bounds, exponent: number, turns = 1): Vec[] {
  const middle = center(b);
  const points: Vec[] = [];
  const perTurn = 720;
  for (let i = 0; i <= Math.round(perTurn * turns); i++) {
    const angle = (2 * Math.PI * i) / perTurn;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    points.push({
      x: middle.x + (b.width / 2) * Math.sign(cos) * Math.pow(Math.abs(cos), 2 / exponent),
      y: middle.y + (b.height / 2) * Math.sign(sin) * Math.pow(Math.abs(sin), 2 / exponent),
    });
  }
  return points;
}

const ellipse = (b: Bounds, turns = 1): Vec[] => superellipse(b, 2, turns);

/** A rectangle whose corners are quarter circles of the given radius. */
function roundedRectangle(b: Bounds, radius: number): Vec[] {
  const right = b.x + b.width;
  const bottom = b.y + b.height;
  const points: Vec[] = [];
  const corner = (cx: number, cy: number, from: number): void => {
    for (let i = 0; i <= 12; i++) {
      const angle = radians(from + (90 * i) / 12);
      points.push({ x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) });
    }
  };
  const side = (from: Vec, to: Vec): void => {
    points.push(...along([from, to]).slice(1, -1));
  };
  corner(right - radius, b.y + radius, -90);
  side({ x: right, y: b.y + radius }, { x: right, y: bottom - radius });
  corner(right - radius, bottom - radius, 0);
  side({ x: right - radius, y: bottom }, { x: b.x + radius, y: bottom });
  corner(b.x + radius, bottom - radius, 90);
  side({ x: b.x, y: bottom - radius }, { x: b.x, y: b.y + radius });
  corner(b.x + radius, b.y + radius, 180);
  side({ x: b.x + radius, y: b.y }, { x: right - radius, y: b.y });
  points.push(points[0]!);
  return points;
}

/** The points turned clockwise (on screen) about the middle of their box. */
function turned(points: readonly Vec[], byDegrees: number): Vec[] {
  const pivot = center(boundsOf(points));
  return points.map((p) => rotateAround(p, pivot, radians(byDegrees)));
}

const moved = (points: readonly Vec[], dx: number, dy: number): Vec[] =>
  points.map((p) => ({ x: p.x + dx, y: p.y + dy }));

describe('isClosed', () => {
  // A 30 x 40 box has a diagonal of 50, so the largest gap that still closes is 10.
  const almostAround = (gap: number): Vec[] => [
    { x: 0, y: 0 },
    { x: 30, y: 0 },
    { x: 30, y: 40 },
    { x: 0, y: 40 },
    { x: 0, y: gap },
  ];

  it('is true when the path returns to exactly where it began', () => {
    expect(isClosed(almostAround(0))).toBe(true);
    expect(isClosed(rectangle(box(10, 20, 100, 50)))).toBe(true);
  });

  it('tolerates a gap of exactly the allowed share of the diagonal', () => {
    expect(CLOSURE_GAP_RATIO * 50).toBe(10);
    expect(isClosed(almostAround(CLOSURE_GAP_RATIO * 50))).toBe(true);
  });

  it('refuses a gap just over the allowed share of the diagonal', () => {
    expect(isClosed(almostAround(CLOSURE_GAP_RATIO * 50 + 0.01))).toBe(false);
    expect(isClosed(almostAround(20))).toBe(false);
  });

  it('is false for a line', () => {
    expect(
      isClosed([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ]),
    ).toBe(false);
  });

  it('is false when there is nothing to go around', () => {
    expect(isClosed([])).toBe(false);
    expect(isClosed([{ x: 5, y: 5 }])).toBe(false);
    expect(
      isClosed([
        { x: 5, y: 5 },
        { x: 5, y: 5 },
      ]),
    ).toBe(false);
  });
});

describe('classifyExponent', () => {
  const step = 1e-9;

  it('names the shape for exponents well inside each band', () => {
    expect(classifyExponent(0.5)).toBe('diamond');
    expect(classifyExponent(1)).toBe('diamond');
    expect(classifyExponent(2)).toBe('circle');
    expect(classifyExponent(5)).toBe('rounded');
    expect(classifyExponent(24)).toBe('rectangle');
    expect(classifyExponent(Infinity)).toBe('rectangle');
  });

  it('gives no shape for exponents between the bands', () => {
    expect(classifyExponent(1.45)).toBeNull();
    expect(classifyExponent(2.8)).toBeNull();
    expect(classifyExponent(10.5)).toBeNull();
  });

  it('ends the diamond band at its edge', () => {
    expect(classifyExponent(DIAMOND_MAX_EXPONENT)).toBe('diamond');
    expect(classifyExponent(DIAMOND_MAX_EXPONENT + step)).toBeNull();
  });

  it('includes both edges of the circle band', () => {
    expect(classifyExponent(CIRCLE_MIN_EXPONENT - step)).toBeNull();
    expect(classifyExponent(CIRCLE_MIN_EXPONENT)).toBe('circle');
    expect(classifyExponent(CIRCLE_MAX_EXPONENT)).toBe('circle');
    expect(classifyExponent(CIRCLE_MAX_EXPONENT + step)).toBeNull();
  });

  it('includes both edges of the rounded band', () => {
    expect(classifyExponent(ROUNDED_MIN_EXPONENT - step)).toBeNull();
    expect(classifyExponent(ROUNDED_MIN_EXPONENT)).toBe('rounded');
    expect(classifyExponent(ROUNDED_MAX_EXPONENT)).toBe('rounded');
    expect(classifyExponent(ROUNDED_MAX_EXPONENT + step)).toBeNull();
  });

  it('begins the rectangle band at its edge', () => {
    expect(classifyExponent(RECTANGLE_MIN_EXPONENT - step)).toBeNull();
    expect(classifyExponent(RECTANGLE_MIN_EXPONENT)).toBe('rectangle');
  });

  it('classifies every candidate the fit can return', () => {
    expect(EXPONENT_CANDIDATES.map(classifyExponent)).toEqual([
      'diamond',
      'diamond',
      'diamond',
      null,
      'circle',
      'circle',
      'circle',
      'circle',
      'circle',
      null,
      'rounded',
      'rounded',
      'rounded',
      'rounded',
      'rounded',
      'rounded',
      'rounded',
      null,
      'rectangle',
      'rectangle',
      'rectangle',
      'rectangle',
    ]);
  });
});

describe('deviationFrom', () => {
  describe('two points in a wide box, worked by hand', () => {
    // Box 20 x 10 around (100, 200). The first point is the middle of the right side; the
    // second is halfway out to the right and halfway down.
    const wide = box(90, 195, 20, 10);
    const points: Vec[] = [
      { x: 110, y: 200 },
      { x: 105, y: 202.5 },
    ];

    it('is zero for a diamond, which both points lie on', () => {
      // Stretched to a square the points are (1, 0) and (0.5, 0.5): |u| + |v| = 1 for both.
      expect(deviationFrom(points, wide, 1)).toBeCloseTo(0, 12);
    });

    it('measures round exponents in the box stretched to a square', () => {
      // p = 2: radii 1 and sqrt(0.5). Mean difference over mean = (1 - s) / (1 + s) = 3 - 2 sqrt(2).
      expect(deviationFrom(points, wide, 2)).toBeCloseTo(3 - 2 * Math.SQRT2, 12);
      // p = 2.8, the last round candidate: radii 1 and 0.5 * 2^(1/2.8).
      const second = 0.5 * Math.pow(2, 1 / 2.8);
      expect(deviationFrom(points, wide, 2.8)).toBeCloseTo((1 - second) / (1 + second), 12);
    });

    it('measures boxy exponents with the straight middle of the long side taken out', () => {
      // Half the short side is 5, so 5 px each side of the middle are taken out of x:
      // (10, 0) becomes (1, 0) and (5, 2.5) becomes (0, 0.5). Radii 1 and 0.5, mean 0.75,
      // mean difference 0.25: one third.
      expect(deviationFrom(points, wide, ROUNDED_MIN_EXPONENT)).toBeCloseTo(1 / 3, 12);
      expect(deviationFrom(points, wide, 4)).toBeCloseTo(1 / 3, 12);
      expect(deviationFrom(points, wide, Infinity)).toBeCloseTo(1 / 3, 12);
    });

    it('does not depend on which side of the middle the points are', () => {
      const mirrored: Vec[] = [
        { x: 90, y: 200 },
        { x: 95, y: 197.5 },
      ];
      expect(deviationFrom(mirrored, wide, 2)).toBeCloseTo(3 - 2 * Math.SQRT2, 12);
      expect(deviationFrom(mirrored, wide, Infinity)).toBeCloseTo(1 / 3, 12);
    });
  });

  describe('three points in a tall box, worked by hand', () => {
    // Box 10 x 20 around (50, 50). Half the short side is 5, so 5 px each side of the middle
    // are taken out of y for boxy exponents.
    const tall = box(45, 40, 10, 20);
    const points: Vec[] = [
      { x: 50, y: 60 },
      { x: 52.5, y: 55 },
      { x: 55, y: 52 },
    ];

    it('takes the straight middle out of the height', () => {
      // (0, 10) -> (0, 1); (2.5, 5) -> (0.5, 0); (5, 2) -> (1, 0). Radii 1, 0.5, 1: mean 5/6,
      // differences 1/6, 1/3, 1/6, so (2/3) / 3 / (5/6) = 4/15.
      expect(deviationFrom(points, tall, Infinity)).toBeCloseTo(4 / 15, 12);
      expect(deviationFrom(points, tall, 3)).toBeCloseTo(4 / 15, 12);
    });

    it('stretches the box for a round exponent', () => {
      // p = 1: (0, 1), (0.5, 0.5), (1, 0.2) give 1, 1, 1.2: mean 16/15, differences 1/15,
      // 1/15, 2/15, so (4/15) / 3 / (16/15) = 1/12.
      expect(deviationFrom(points, tall, 1)).toBeCloseTo(1 / 12, 12);
    });
  });

  it('is zero for an exact ellipse at exponent 2 and clearly more at the others', () => {
    const outline = ellipse(box(60, 80, 220, 60));
    const frame = boundsOf(outline);
    expect(deviationFrom(outline, frame, 2)).toBeCloseTo(0, 12);
    expect(deviationFrom(outline, frame, 1)).toBeGreaterThan(0.08);
    expect(deviationFrom(outline, frame, 1.6)).toBeGreaterThan(0.02);
    expect(deviationFrom(outline, frame, 2.6)).toBeGreaterThan(0.02);
    expect(deviationFrom(outline, frame, Infinity)).toBeGreaterThan(0.1);
  });

  it('is zero for an exact rectangle at an infinite exponent and clearly more at the others', () => {
    const outline = rectangle(box(60, 80, 220, 60));
    const frame = boundsOf(outline);
    expect(deviationFrom(outline, frame, Infinity)).toBeCloseTo(0, 12);
    expect(deviationFrom(outline, frame, 5)).toBeGreaterThan(0.015);
    expect(deviationFrom(outline, frame, 2)).toBeGreaterThan(0.08);
    expect(deviationFrom(outline, frame, 1)).toBeGreaterThan(0.15);
  });

  it('is zero for an exact diamond at exponent 1 and clearly more at the others', () => {
    const outline = diamond(box(60, 80, 220, 60));
    const frame = boundsOf(outline);
    expect(deviationFrom(outline, frame, 1)).toBeCloseTo(0, 12);
    expect(deviationFrom(outline, frame, 1.3)).toBeGreaterThan(0.02);
    expect(deviationFrom(outline, frame, 2)).toBeGreaterThan(0.08);
    expect(deviationFrom(outline, frame, Infinity)).toBeGreaterThan(0.2);
  });

  it('is zero for an exact superellipse at its own exponent', () => {
    const square = box(100, 100, 120, 120);
    expect(deviationFrom(superellipse(square, 4), square, 4)).toBeCloseTo(0, 12);
    expect(deviationFrom(superellipse(square, 4), square, 2)).toBeGreaterThan(0.03);
    expect(deviationFrom(superellipse(square, 4), square, Infinity)).toBeGreaterThan(0.02);
  });

  it('ignores a straight middle put into the longer side of a boxy shape', () => {
    const square = box(100, 100, 120, 120);
    const corners = superellipse(square, 4);
    // Pull the right half 100 px to the right: a long shape with the same corners.
    const wide = corners.map((p) => (p.x > 160 ? { x: p.x + 100, y: p.y } : p));
    expect(deviationFrom(wide, box(100, 100, 220, 120), 4)).toBeCloseTo(0, 12);
    // And the bottom half 100 px down.
    const tall = corners.map((p) => (p.y > 160 ? { x: p.x, y: p.y + 100 } : p));
    expect(deviationFrom(tall, box(100, 100, 120, 220), 4)).toBeCloseTo(0, 12);
    // A round exponent stretches the box instead, which flattens those corners.
    expect(deviationFrom(wide, box(100, 100, 220, 120), 2.8)).toBeGreaterThan(0.02);
  });
});

describe('fitExponent', () => {
  it('finds the exponent of every exact superellipse in a square box', () => {
    const square = box(100, 100, 120, 120);
    for (const candidate of EXPONENT_CANDIDATES) {
      if (candidate === Infinity) {
        continue;
      }
      const fit = fitExponent(superellipse(square, candidate), square);
      expect(fit.exponent).toBe(candidate);
      expect(fit.deviation).toBeCloseTo(0, 12);
    }
  });

  it('finds the exponent of every exact round superellipse in a long box', () => {
    const long = box(60, 80, 220, 80);
    for (const candidate of EXPONENT_CANDIDATES.filter((p) => p < ROUNDED_MIN_EXPONENT)) {
      const fit = fitExponent(superellipse(long, candidate), long);
      expect(fit.exponent).toBe(candidate);
      expect(fit.deviation).toBeCloseTo(0, 12);
    }
  });

  it('gives an infinite exponent for an exact rectangle', () => {
    const outline = rectangle(box(60, 80, 220, 60));
    const fit = fitExponent(outline, boundsOf(outline));
    expect(fit.exponent).toBe(Infinity);
    expect(fit.deviation).toBeCloseTo(0, 12);
    const corners: Vec[] = [
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 200, y: 150 },
      { x: 200, y: 200 },
      { x: 100, y: 200 },
    ];
    expect(fitExponent(corners, box(100, 100, 100, 100))).toEqual({
      exponent: Infinity,
      deviation: 0,
    });
  });

  it('gives exponent 1 for an exact diamond and 2 for an exact ellipse', () => {
    const frame = box(60, 80, 220, 60);
    expect(fitExponent(diamond(frame), frame).exponent).toBe(1);
    expect(fitExponent(ellipse(frame), frame).exponent).toBe(2);
  });

  it('keeps the first of several candidates that fit equally well', () => {
    // The four points where every superellipse touches its box.
    const frame = box(0, 0, 100, 60);
    const touching: Vec[] = [
      { x: 100, y: 30 },
      { x: 50, y: 60 },
      { x: 0, y: 30 },
      { x: 50, y: 0 },
    ];
    expect(fitExponent(touching, frame)).toEqual({ exponent: 1, deviation: 0 });
  });

  it('reports the smallest deviation of all candidates', () => {
    const triangle = along([
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 150, y: 180 },
      { x: 100, y: 100 },
    ]);
    const frame = boundsOf(triangle);
    const all = EXPONENT_CANDIDATES.map((candidate) => deviationFrom(triangle, frame, candidate));
    const fit = fitExponent(triangle, frame);
    expect(fit.deviation).toBe(Math.min(...all));
    expect(fit.exponent).toBe(EXPONENT_CANDIDATES[all.indexOf(fit.deviation)]);
    expect(fit.deviation).toBeGreaterThan(HOPELESS_FIT_DEVIATION);
  });
});

describe('estimateTilt', () => {
  const longBox = rectangle(box(70, 80, 200, 60));
  const tallBox = rectangle(box(140, 10, 60, 200));
  const squareCorners: Vec[] = [
    { x: 120, y: 60 },
    { x: 220, y: 60 },
    { x: 220, y: 160 },
    { x: 120, y: 160 },
    { x: 120, y: 60 },
  ];

  it('is zero for fewer than four points', () => {
    expect(estimateTilt([])).toBe(0);
    expect(
      estimateTilt([
        { x: 0, y: 0 },
        { x: 100, y: 10 },
        { x: 200, y: 20 },
      ]),
    ).toBe(0);
  });

  it('reads four points', () => {
    const line: Vec[] = [
      { x: 0, y: 0 },
      { x: 100, y: 10 },
      { x: 200, y: 20 },
      { x: 300, y: 30 },
    ];
    expect(estimateTilt(line)).toBeCloseTo(Math.atan(0.1), 9);
  });

  it('is zero for an upright box', () => {
    expect(estimateTilt(longBox)).toBeCloseTo(0, 9);
    expect(estimateTilt(tallBox)).toBeCloseTo(0, 9);
  });

  it('reads the tilt of a long box from its long axis, clockwise positive', () => {
    expect(degrees(estimateTilt(turned(longBox, 10)))).toBeCloseTo(10, 6);
    expect(degrees(estimateTilt(turned(longBox, -10)))).toBeCloseTo(-10, 6);
    expect(degrees(estimateTilt(turned(longBox, 3)))).toBeCloseTo(3, 6);
  });

  it('measures the tilt of a tall box from the vertical', () => {
    expect(degrees(estimateTilt(turned(tallBox, 10)))).toBeCloseTo(10, 6);
    expect(degrees(estimateTilt(turned(tallBox, -10)))).toBeCloseTo(-10, 6);
  });

  it('reads the tilt of a long ellipse, which has no straight edges', () => {
    expect(degrees(estimateTilt(turned(ellipse(box(60, 80, 220, 60)), 10)))).toBeCloseTo(10, 6);
    expect(degrees(estimateTilt(turned(ellipse(box(140, 10, 60, 220)), -10)))).toBeCloseTo(-10, 6);
  });

  it('gives up beyond the largest tilt it straightens', () => {
    expect(degrees(estimateTilt(turned(longBox, MAX_TILT_DEGREES - 1)))).toBeCloseTo(14, 6);
    expect(estimateTilt(turned(longBox, MAX_TILT_DEGREES + 1))).toBe(0);
    expect(estimateTilt(turned(longBox, 20))).toBe(0);
    expect(estimateTilt(turned(longBox, -20))).toBe(0);
    expect(estimateTilt(turned(longBox, 45))).toBe(0);
  });

  it('reads the tilt of a square from the directions of its edges', () => {
    expect(degrees(estimateTilt(turned(squareCorners, 8)))).toBeCloseTo(8, 6);
    expect(degrees(estimateTilt(turned(squareCorners, -8)))).toBeCloseTo(-8, 6);
    expect(degrees(estimateTilt(turned(rectangle(box(120, 60, 100, 100)), 8)))).toBeCloseTo(8, 6);
  });

  it('gives up on a square turned beyond the largest tilt', () => {
    expect(degrees(estimateTilt(turned(squareCorners, MAX_TILT_DEGREES - 1)))).toBeCloseTo(14, 6);
    expect(estimateTilt(turned(squareCorners, MAX_TILT_DEGREES + 1))).toBe(0);
    expect(estimateTilt(turned(squareCorners, 30))).toBe(0);
  });

  it('is zero for a circle, which has neither a long axis nor agreeing edges', () => {
    expect(estimateTilt(ellipse(box(100, 100, 100, 100)))).toBe(0);
  });

  describe('a square sheared sideways', () => {
    // The top edge stays put and the bottom edge slides right by `shift`. The long axis of
    // such a shape lies near the diagonal, far beyond the allowed tilt, while its edges say
    // it leans only a little.
    const sheared = (shift: number): Vec[] => [
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 200 + shift, y: 200 },
      { x: 100 + shift, y: 200 },
      { x: 100, y: 100 },
    ];

    it('is read by its edges while it is still compact', () => {
      // Two level edges of length 100 and two leaning ones. With angles multiplied by four:
      const lean = Math.atan2(100, 9);
      const length = Math.hypot(9, 100);
      const expected =
        Math.atan2(2 * length * Math.sin(4 * lean), 200 + 2 * length * Math.cos(4 * lean)) / 4;
      expect(estimateTilt(sheared(9))).toBeCloseTo(expected, 9);
      expect(degrees(estimateTilt(sheared(9)))).toBeCloseTo(-2.5766, 3);
      expect(degrees(estimateTilt(along(sheared(9))))).toBeCloseTo(-2.5766, 3);
    });

    it('is read by its long axis once that is pronounced enough, and then given up', () => {
      expect(estimateTilt(sheared(10))).toBe(0);
      expect(estimateTilt(sheared(20))).toBe(0);
      expect(estimateTilt(along(sheared(10)))).toBe(0);
    });
  });

  describe('an eight-sided outline whose edges only partly agree', () => {
    // Four sides along the axes, each `straight` long, and four diagonal sides, each `slanted`
    // long. With angles multiplied by four the two kinds point opposite ways, so the edges
    // agree by (straight - slanted) / (straight + slanted).
    const octagon = (straight: number, slanted: number): Vec[] => {
      const k = slanted / Math.SQRT2;
      const steps: (readonly [number, number])[] = [
        [straight, 0],
        [k, k],
        [0, straight],
        [-k, k],
        [-straight, 0],
        [-k, -k],
        [0, -straight],
        [k, -k],
      ];
      const points: Vec[] = [{ x: 100, y: 100 }];
      for (const [dx, dy] of steps) {
        const last = points[points.length - 1]!;
        points.push({ x: last.x + dx, y: last.y + dy });
      }
      return points;
    };

    it('is read when the agreement is a little over the least allowed', () => {
      // (31 - 10) / (31 + 10) = 0.512
      expect(degrees(estimateTilt(turned(octagon(31, 10), 5)))).toBeCloseTo(5, 6);
      expect(degrees(estimateTilt(turned(octagon(31, 10), -5)))).toBeCloseTo(-5, 6);
    });

    it('is not read when the agreement is a little under the least allowed', () => {
      // (29 - 10) / (29 + 10) = 0.487
      expect(estimateTilt(turned(octagon(29, 10), 5))).toBe(0);
      expect(estimateTilt(turned(octagon(20, 10), 5))).toBe(0);
    });
  });
});

describe('windingTurns', () => {
  const loop = ellipse(box(-50, -50, 100, 100));
  const origin: Vec = { x: 0, y: 0 };

  it('is one for a single loop, whichever way it is drawn', () => {
    expect(windingTurns(loop, origin)).toBeCloseTo(1, 9);
    expect(windingTurns([...loop].reverse(), origin)).toBeCloseTo(1, 9);
  });

  it('is one around any point inside the loop', () => {
    expect(windingTurns(loop, { x: 10, y: -20 })).toBeCloseTo(1, 9);
    expect(windingTurns(moved(loop, 300, 200), { x: 290, y: 215 })).toBeCloseTo(1, 9);
  });

  it('is zero around a point outside the loop', () => {
    expect(windingTurns(loop, { x: 200, y: 0 })).toBeCloseTo(0, 9);
    expect(windingTurns(loop, { x: -30, y: -200 })).toBeCloseTo(0, 9);
  });

  it('is two for a loop drawn twice over', () => {
    expect(windingTurns(ellipse(box(-50, -50, 100, 100), 2), origin)).toBeCloseTo(2, 9);
  });

  it('is the share of the circle for an open arc', () => {
    expect(windingTurns(ellipse(box(-50, -50, 100, 100), 0.5), origin)).toBeCloseTo(0.5, 9);
    expect(windingTurns(ellipse(box(-50, -50, 100, 100), 0.25), origin)).toBeCloseTo(0.25, 9);
  });

  it('is one around each half of a figure-eight and zero beside it', () => {
    const eight: Vec[] = [];
    for (let i = 0; i <= 360; i++) {
      const angle = radians(i);
      eight.push({ x: 200 + 80 * Math.sin(angle), y: 200 + 60 * Math.sin(2 * angle) });
    }
    expect(windingTurns(eight, { x: 240, y: 200 })).toBeCloseTo(1, 9);
    expect(windingTurns(eight, { x: 160, y: 200 })).toBeCloseTo(1, 9);
    expect(windingTurns(eight, { x: 200, y: 260 })).toBeCloseTo(0, 9);
  });

  it('counts a step straight across the point and back as no turn', () => {
    const acrossAndBack: Vec[] = [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 1, y: 0 },
    ];
    expect(windingTurns(acrossAndBack, origin)).toBe(0);
  });

  it('is zero for fewer than two points', () => {
    expect(windingTurns([], origin)).toBe(0);
    expect(windingTurns([{ x: 3, y: 4 }], origin)).toBe(0);
  });
});

describe('fitShape', () => {
  describe('exact outlines', () => {
    it('recognizes a rectangle', () => {
      const outcome = fitShape(rectangle(box(100, 100, 100, 100)));
      expect(outcome).toEqual({
        ok: true,
        fit: { shape: 'rectangle', exponent: Infinity, deviation: 0 },
      });
    });

    it('recognizes an ellipse as a circle', () => {
      const outcome = fitShape(ellipse(box(100, 100, 100, 100)));
      expect(outcome).toMatchObject({ ok: true, fit: { shape: 'circle', exponent: 2 } });
      expect(outcome.ok && outcome.fit.deviation).toBeLessThan(0.005);
    });

    it('recognizes a diamond', () => {
      const outcome = fitShape(diamond(box(100, 100, 100, 100)));
      expect(outcome).toMatchObject({ ok: true, fit: { shape: 'diamond', exponent: 1 } });
      // The 64 samples miss three of the four points of the diamond by a fraction of a step.
      expect(outcome.ok && outcome.fit.deviation).toBeCloseTo(1 / (FIT_SAMPLES - 1), 9);
    });

    it('recognizes a rounded rectangle', () => {
      const outcome = fitShape(roundedRectangle(box(100, 100, 100, 100), 25));
      expect(outcome).toMatchObject({ ok: true, fit: { shape: 'rounded', exponent: 5 } });
      expect(outcome.ok && outcome.fit.deviation).toBeLessThan(0.01);
    });

    it('gives the shape for every exact superellipse inside a band', () => {
      const square = box(110, 50, 120, 120);
      const shapes = [1, 1.3, 1.6, 2.6, 3, 9, 12, 24].map((exponent) => {
        const outcome = fitShape(superellipse(square, exponent));
        return outcome.ok ? [outcome.fit.shape, outcome.fit.exponent] : outcome.reason;
      });
      expect(shapes).toEqual([
        ['diamond', 1],
        ['diamond', 1.3],
        ['circle', 1.6],
        ['circle', 2.6],
        ['rounded', 3],
        ['rounded', 9],
        ['rectangle', 12],
        ['rectangle', 24],
      ]);
    });
  });

  describe('long shapes: boxy against round', () => {
    const long = box(60, 80, 220, 60);

    it('reads a long plain rectangle as a rectangle', () => {
      const outcome = fitShape(rectangle(long));
      expect(outcome).toMatchObject({ ok: true, fit: { shape: 'rectangle', exponent: Infinity } });
    });

    it('reads a long rectangle with small round corners as rounded', () => {
      const outcome = fitShape(roundedRectangle(long, 15));
      expect(outcome).toMatchObject({ ok: true, fit: { shape: 'rounded', exponent: 5 } });
    });

    it('reads a stadium, whose ends are half circles, as rounded', () => {
      const outcome = fitShape(roundedRectangle(long, 30));
      expect(outcome).toMatchObject({ ok: true, fit: { shape: 'rounded', exponent: 3 } });
    });

    it('reads a long ellipse as a circle', () => {
      const outcome = fitShape(ellipse(long));
      expect(outcome).toMatchObject({ ok: true, fit: { shape: 'circle', exponent: 2 } });
    });

    it('reads a long diamond as a diamond', () => {
      const outcome = fitShape(diamond(long));
      expect(outcome).toMatchObject({ ok: true, fit: { shape: 'diamond', exponent: 1 } });
    });

    it('reads the same shapes standing on end', () => {
      const tall = box(80, 60, 60, 220);
      const shapes = [
        rectangle(tall),
        roundedRectangle(tall, 15),
        roundedRectangle(tall, 30),
        ellipse(tall),
        diamond(tall),
      ].map((outline) => {
        const outcome = fitShape(outline);
        return outcome.ok ? outcome.fit.shape : outcome.reason;
      });
      expect(shapes).toEqual(['rectangle', 'rounded', 'rounded', 'circle', 'diamond']);
    });
  });

  describe('refusals', () => {
    it('refuses an outline that is not closed', () => {
      const threeSides = along([
        { x: 100, y: 100 },
        { x: 200, y: 100 },
        { x: 200, y: 180 },
        { x: 100, y: 180 },
      ]);
      expect(fitShape(threeSides)).toEqual({ ok: false, reason: 'open' });
      expect(fitShape([])).toEqual({ ok: false, reason: 'open' });
    });

    it('refuses an outline narrower than the smallest side', () => {
      expect(fitShape(rectangle(box(100, 100, MIN_SHAPE_SIDE - 0.5, 60)))).toEqual({
        ok: false,
        reason: 'small',
      });
    });

    it('refuses an outline lower than the smallest side', () => {
      expect(fitShape(rectangle(box(100, 100, 60, MIN_SHAPE_SIDE - 0.5)))).toEqual({
        ok: false,
        reason: 'small',
      });
    });

    it('accepts an outline of exactly the smallest width or height', () => {
      expect(fitShape(rectangle(box(100, 100, MIN_SHAPE_SIDE, 60)))).toMatchObject({
        ok: true,
        fit: { shape: 'rectangle' },
      });
      expect(fitShape(rectangle(box(100, 100, 60, MIN_SHAPE_SIDE)))).toMatchObject({
        ok: true,
        fit: { shape: 'rectangle' },
      });
    });

    it('says an open small outline is open, and a small double loop is small', () => {
      expect(
        fitShape([
          { x: 0, y: 0 },
          { x: 10, y: 0 },
        ]),
      ).toEqual({ ok: false, reason: 'open' });
      expect(fitShape(ellipse(box(0, 0, 20, 20), 2))).toEqual({ ok: false, reason: 'small' });
    });

    it('refuses a loop drawn twice over', () => {
      expect(fitShape(ellipse(box(100, 100, 100, 100), 2))).toEqual({
        ok: false,
        reason: 'winding',
      });
    });

    it('refuses a closed outline that does not go around its own middle', () => {
      // A thin closed L: the middle of its box is outside it.
      const bracket = along([
        { x: 0, y: 0 },
        { x: 120, y: 0 },
        { x: 120, y: 20 },
        { x: 20, y: 20 },
        { x: 20, y: 120 },
        { x: 0, y: 120 },
        { x: 0, y: 0 },
      ]);
      expect(fitShape(bracket)).toEqual({ ok: false, reason: 'winding' });
    });

    describe('the limits on how far an outline goes around', () => {
      // Out from near the middle, around a circle by `turns`, and back in to near the middle.
      // The ends are close together, so it is closed, and it goes around exactly `turns` times.
      const slice = (turns: number): Vec[] => {
        const middle: Vec = { x: 200, y: 200 };
        const at = (radius: number, angle: number): Vec => ({
          x: middle.x + radius * Math.cos(angle),
          y: middle.y + radius * Math.sin(angle),
        });
        const sweep = turns * 2 * Math.PI;
        const steps = Math.round(turns * 360);
        const arc: Vec[] = [];
        for (let i = 1; i < steps; i++) {
          arc.push(at(80, (sweep * i) / steps));
        }
        return [...along([at(16, 0), at(80, 0)]), ...arc, ...along([at(80, sweep), at(16, sweep)])];
      };

      it('refuses a little less than the fewest turns', () => {
        expect(isClosed(slice(0.84))).toBe(true);
        expect(fitShape(slice(0.84))).toEqual({ ok: false, reason: 'winding' });
        expect(fitShape(slice(0.7))).toEqual({ ok: false, reason: 'winding' });
      });

      it('does not refuse a little more than the fewest turns for its winding', () => {
        expect(fitShape(slice(0.86))).toMatchObject({ ok: false, reason: 'poor' });
      });

      it('does not refuse a little less than the most turns for its winding', () => {
        expect(fitShape(slice(1.24))).toMatchObject({ ok: false, reason: 'poor' });
      });

      it('refuses a little more than the most turns', () => {
        expect(isClosed(slice(1.26))).toBe(true);
        expect(fitShape(slice(1.26))).toEqual({ ok: false, reason: 'winding' });
        expect(fitShape(slice(1.5))).toEqual({ ok: false, reason: 'winding' });
      });
    });

    it('refuses a triangle as a poor fit, with the best exponent and its deviation', () => {
      const triangle = along([
        { x: 100, y: 100 },
        { x: 200, y: 100 },
        { x: 150, y: 180 },
        { x: 100, y: 100 },
      ]);
      const outcome = fitShape(triangle);
      expect(outcome).toMatchObject({ ok: false, reason: 'poor', exponent: 2.8 });
      expect(!outcome.ok && outcome.reason === 'poor' && outcome.deviation).toBeCloseTo(0.2688, 3);
    });

    describe('a circle with five bumps', () => {
      // The radius swings by `depth` to each side of 60, five times around.
      const bumpy = (depth: number): Vec[] => {
        const points: Vec[] = [];
        for (let i = 0; i <= 720; i++) {
          const angle = radians(i / 2);
          const radius = 60 * (1 + depth * Math.cos(5 * angle));
          points.push({ x: 200 + radius * Math.cos(angle), y: 200 + radius * Math.sin(angle) });
        }
        return points;
      };

      it('is still a circle when the bumps keep the deviation just under the limit', () => {
        const outcome = fitShape(bumpy(0.12));
        expect(outcome).toMatchObject({ ok: true, fit: { shape: 'circle', exponent: 1.8 } });
        expect(outcome.ok && outcome.fit.deviation).toBeGreaterThan(MAX_FIT_DEVIATION - 0.003);
        expect(outcome.ok && outcome.fit.deviation).toBeLessThan(MAX_FIT_DEVIATION);
      });

      it('is a poor fit when the bumps push the deviation just over the limit', () => {
        const outcome = fitShape(bumpy(0.13));
        expect(outcome).toMatchObject({ ok: false, reason: 'poor', exponent: 1.8 });
        const deviation = !outcome.ok && outcome.reason === 'poor' ? outcome.deviation : NaN;
        expect(deviation).toBeGreaterThan(MAX_FIT_DEVIATION);
        expect(deviation).toBeLessThan(MAX_FIT_DEVIATION + 0.006);
      });
    });

    it('refuses exact superellipses whose exponents fall between the bands as ambiguous', () => {
      const square = box(110, 50, 120, 120);
      for (const exponent of [1.45, 2.8, 10.5]) {
        const outcome = fitShape(superellipse(square, exponent));
        expect(outcome).toMatchObject({ ok: false, reason: 'ambiguous', exponent });
        expect(!outcome.ok && outcome.reason === 'ambiguous' && outcome.deviation).toBeLessThan(
          0.005,
        );
      }
    });
  });

  describe('tilted outlines', () => {
    const longBox = rectangle(box(70, 80, 200, 60));

    it('straightens a long box tilted within the limit', () => {
      for (const tilt of [10, -10, 5, MAX_TILT_DEGREES - 1]) {
        const outcome = fitShape(turned(longBox, tilt));
        expect(outcome).toMatchObject({
          ok: true,
          fit: { shape: 'rectangle', exponent: Infinity },
        });
        expect(outcome.ok && outcome.fit.deviation).toBeLessThan(0.001);
      }
    });

    it('straightens other long shapes tilted within the limit', () => {
      const long = box(60, 80, 220, 60);
      expect(fitShape(turned(roundedRectangle(long, 15), 8))).toMatchObject({
        ok: true,
        fit: { shape: 'rounded', exponent: 5 },
      });
      expect(fitShape(turned(ellipse(long), -8))).toMatchObject({
        ok: true,
        fit: { shape: 'circle', exponent: 2 },
      });
    });

    it('does not straighten a long box tilted beyond the limit', () => {
      expect(fitShape(turned(longBox, 20))).toMatchObject({ ok: false, reason: 'poor' });
    });

    it('tries a little to each side of a tilt it could not estimate', () => {
      // The edges of a square diamond say "45 degrees", which is beyond the limit, so the
      // estimate is zero. Turned by 3 degrees either way, the last offsets tried put it
      // exactly upright again, and it reads as well as if it had never been turned.
      const upright = diamond(box(120, 60, 100, 100));
      expect(estimateTilt(resample(turned(upright, 3), FIT_SAMPLES))).toBe(0);
      for (const tilt of [3, -3, 1.5, -1.5]) {
        const outcome = fitShape(turned(upright, tilt));
        expect(outcome).toMatchObject({ ok: true, fit: { shape: 'diamond', exponent: 1 } });
        expect(outcome.ok && outcome.fit.deviation).toBeCloseTo(1 / (FIT_SAMPLES - 1), 9);
      }
    });

    it('keeps the best reading when a later one is worse', () => {
      // Turned by 2 degrees, the nearest offset (1.5) is not the last one tried.
      const outcome = fitShape(turned(diamond(box(120, 60, 100, 100)), 2));
      expect(outcome).toMatchObject({ ok: true, fit: { shape: 'diamond', exponent: 1 } });
      expect(outcome.ok && outcome.fit.deviation).toBeLessThan(0.018);
    });

    it('does not try other tilts when the first reading is hopeless', () => {
      // A thin box at 17 degrees: no estimate, and a first reading far beyond hope. Turning
      // it 3 degrees back would read better, but is not tried.
      const thin = turned(rectangle(box(50, 185, 300, 30)), 17);
      const sampled = resample(thin, FIT_SAMPLES);
      const pivot = center(boundsOf(thin));
      const first = fitExponent(sampled, boundsOf(sampled));
      const turnedBack = sampled.map((p) => rotateAround(p, pivot, radians(-3)));
      const later = fitExponent(turnedBack, boundsOf(turnedBack));

      expect(estimateTilt(sampled)).toBe(0);
      expect(first.deviation).toBeGreaterThan(HOPELESS_FIT_DEVIATION);
      expect(later.deviation).toBeLessThan(first.deviation - 0.01);
      expect(fitShape(thin)).toEqual({
        ok: false,
        reason: 'poor',
        exponent: first.exponent,
        deviation: first.deviation,
      });
    });
  });

  describe('simulated hand-drawn outlines', () => {
    it.each([1, 2, 3])('recognizes each shape drawn with seed %i', (seed) => {
      const rng = createRng(seed);
      const outcomes = [
        sketchRectangle(rng, box(80, 80, 140, 70)),
        sketchRounded(rng, box(80, 80, 140, 70), 17),
        sketchDiamond(rng, box(80, 80, 130, 90)),
        sketchEllipse(rng, box(80, 80, 170, 80)),
        sketchRectangle(rng, box(80, 80, 140, 70), { tilt: 8 }),
      ].map((strokes) => {
        const outcome = fitShape(strokes[0]!);
        return outcome.ok ? outcome.fit.shape : outcome.reason;
      });
      expect(outcomes).toEqual(['rectangle', 'rounded', 'diamond', 'circle', 'rectangle']);
    });

    it('refuses a scribble as open', () => {
      const rng = createRng(1);
      expect(fitShape(sketchScribble(rng, { x: 200, y: 200 }, 120)[0]!)).toEqual({
        ok: false,
        reason: 'open',
      });
    });
  });
});
