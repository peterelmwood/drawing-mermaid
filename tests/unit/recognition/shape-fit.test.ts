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
import { isStraightSided, readPolygon } from '../../../src/core/recognition/polygon';
import {
  CIRCLE_MAX_EXPONENT,
  CIRCLE_MIN_EXPONENT,
  CLOSURE_GAP_RATIO,
  DIAMOND_MAX_EXPONENT,
  HEXAGON_CORNERS,
  HEXAGON_MIN_TURN_DEGREES,
  POLYGON_WINS_RATIO,
  REFUSED_POLYGON_MIN_CORNERS,
  REFUSED_POLYGON_MIN_TURN_SHARE,
  EXPONENT_CANDIDATES,
  FIT_SAMPLES,
  EVEN_SLANT_TOLERANCE_DEGREES,
  HOPELESS_FIT_DEVIATION,
  LONG_SHAPE_MIN_VARIANCE_RATIO,
  MAX_FIT_DEVIATION,
  MAX_TILT_DEGREES,
  MIN_SHAPE_SIDE,
  RECTANGLE_MIN_EXPONENT,
  ROUNDED_MAX_EXPONENT,
  ROUNDED_MIN_EXPONENT,
} from '../../../src/core/recognition/thresholds';
import { box } from '../../support/builders';
import {
  closed,
  ellipseOutline,
  flatHexagon,
  regularPolygon,
  roundedOutline,
  turnedAbout,
  unevenPolygon,
} from '../../support/figures';
import {
  createRng,
  sketchDiamond,
  sketchEllipse,
  sketchHexagon,
  sketchPolygon,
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

  // A box that is longer than wide, but not long: its long axis gives the tilt, up to the limit.
  const midBox = rectangle(box(100, 100, 120, 100));

  it('gives up beyond the largest tilt it straightens, for a box that is not long', () => {
    expect(degrees(estimateTilt(turned(midBox, MAX_TILT_DEGREES - 1)))).toBeCloseTo(14, 6);
    expect(estimateTilt(turned(midBox, MAX_TILT_DEGREES + 1))).toBe(0);
    expect(estimateTilt(turned(midBox, 20))).toBe(0);
    expect(estimateTilt(turned(midBox, -20))).toBe(0);
    expect(estimateTilt(turned(midBox, 45))).toBe(0);
  });

  describe('a long shape (002 research R14)', () => {
    it('shows its tilt at any angle', () => {
      expect(degrees(estimateTilt(turned(longBox, MAX_TILT_DEGREES - 1)))).toBeCloseTo(14, 6);
      expect(degrees(estimateTilt(turned(longBox, MAX_TILT_DEGREES + 1)))).toBeCloseTo(16, 6);
      expect(degrees(estimateTilt(turned(longBox, 20)))).toBeCloseTo(20, 6);
      expect(degrees(estimateTilt(turned(longBox, -20)))).toBeCloseTo(-20, 6);
      expect(degrees(estimateTilt(turned(longBox, 44)))).toBeCloseTo(44, 6);
      expect(degrees(estimateTilt(turned(longBox, -44)))).toBeCloseTo(-44, 6);
      expect(degrees(estimateTilt(turned(ellipse(box(60, 80, 220, 60)), 30)))).toBeCloseTo(30, 6);
    });

    it('is measured from the nearer of horizontal and vertical', () => {
      // Turned by 60 degrees, the long axis is 30 degrees from the vertical.
      expect(degrees(estimateTilt(turned(longBox, 60)))).toBeCloseTo(-30, 6);
      expect(degrees(estimateTilt(turned(longBox, -60)))).toBeCloseTo(30, 6);
      expect(degrees(estimateTilt(turned(longBox, 46)))).toBeCloseTo(-44, 1);
      expect(degrees(estimateTilt(turned(longBox, -46)))).toBeCloseTo(44, 1);
      expect(degrees(estimateTilt(turned(longBox, 120)))).toBeCloseTo(30, 6);
      expect(degrees(estimateTilt(turned(longBox, 90)))).toBeCloseTo(0, 6);
      expect(degrees(estimateTilt(turned(tallBox, 30)))).toBeCloseTo(30, 6);
    });

    it('is laid horizontally when its long axis is at 45 degrees exactly, either way', () => {
      // A bar along the diagonal, with corners for which the sums come out even.
      const down: Vec[] = [
        { x: 0, y: 0 },
        { x: 100, y: 100 },
        { x: 90, y: 110 },
        { x: -10, y: 10 },
        { x: 0, y: 0 },
      ];
      const up = down.map(({ x, y }) => ({ x, y: -y }));
      // Turning back by 45 degrees lays the first one flat; so does -45 degrees for the other.
      expect(estimateTilt(down)).toBe(Math.PI / 4);
      expect(estimateTilt(up)).toBe(-Math.PI / 4);
    });

    it('is laid horizontally when its long axis is within a tenth of a degree of 45', () => {
      expect(EVEN_SLANT_TOLERANCE_DEGREES).toBe(0.1);
      // The long axis of this one is read exactly, having no corners to sample.
      const long = ellipse(box(60, 80, 220, 60));
      expect(degrees(estimateTilt(turned(long, 45.09)))).toBeCloseTo(45.09, 6);
      expect(degrees(estimateTilt(turned(long, 45.11)))).toBeCloseTo(-44.89, 6);
      expect(degrees(estimateTilt(turned(long, -45.09)))).toBeCloseTo(-45.09, 6);
      expect(degrees(estimateTilt(turned(long, -45.11)))).toBeCloseTo(44.89, 6);
      expect(degrees(estimateTilt(turned(long, 135)))).toBeCloseTo(-45, 6);
    });

    // Four points on the axes of an ellipse: the variances along and across are as a² to b².
    const cross = (ratio: number): Vec[] => {
      const a = 100 * Math.sqrt(ratio);
      const points: Vec[] = [
        { x: a, y: 0 },
        { x: 0, y: 100 },
        { x: -a, y: 0 },
        { x: 0, y: -100 },
        { x: a, y: 0 },
      ];
      return points.map((p) => rotateAround(p, { x: 0, y: 0 }, radians(30)));
    };

    it('is long from a variance ratio of 1.8', () => {
      expect(LONG_SHAPE_MIN_VARIANCE_RATIO).toBe(1.8);
      expect(degrees(estimateTilt(cross(1.8001)))).toBeCloseTo(30, 6);
      expect(degrees(estimateTilt(cross(2.5)))).toBeCloseTo(30, 6);
      // Below it the long axis still gives the tilt, but 30 degrees is beyond the limit.
      expect(estimateTilt(cross(1.7999))).toBe(0);
      expect(estimateTilt(cross(1.3))).toBe(0);
    });

    it('is long at the ratio itself', () => {
      // Points on the two diagonals, in pairs about the middle, for which the sums are exact:
      // 36 along the long axis and 20 across it.
      const atRatio: Vec[] = [
        { x: 3, y: 3 },
        { x: -3, y: -3 },
        { x: 1, y: -1 },
        { x: -1, y: 1 },
        { x: 2, y: -2 },
        { x: -2, y: 2 },
        { x: 3, y: 3 },
      ];
      expect(36 / 20).toBe(LONG_SHAPE_MIN_VARIANCE_RATIO);
      expect(estimateTilt(atRatio)).toBe(Math.PI / 4);
      // One more pair across makes it 36 to 20.5.
      const under: Vec[] = [
        ...atRatio.slice(0, 6),
        { x: 0.5, y: -0.5 },
        { x: -0.5, y: 0.5 },
        { x: 3, y: 3 },
      ];
      expect(estimateTilt(under)).toBe(0);
    });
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
        fit: {
          shape: 'rectangle',
          exponent: Infinity,
          deviation: 0,
          tilt: expect.closeTo(0, 9) as number,
          straightened: null,
        },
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

    describe('a circle with bumps', () => {
      // The radius swings by `depth` to each side of 60, seven times around.
      const bumpy = (depth: number, bumps = 7): Vec[] => {
        const points: Vec[] = [];
        for (let i = 0; i <= 720; i++) {
          const angle = radians(i / 2);
          const radius = 60 * (1 + depth * Math.cos(bumps * angle));
          points.push({ x: 200 + radius * Math.cos(angle), y: 200 + radius * Math.sin(angle) });
        }
        return points;
      };

      it('is still a circle when the bumps keep the deviation just under the limit', () => {
        const outcome = fitShape(bumpy(0.13));
        expect(outcome).toMatchObject({ ok: true, fit: { shape: 'circle', exponent: 2 } });
        expect(outcome.ok && outcome.fit.deviation).toBeGreaterThan(MAX_FIT_DEVIATION - 0.003);
        expect(outcome.ok && outcome.fit.deviation).toBeLessThan(MAX_FIT_DEVIATION);
      });

      it('is a poor fit when the bumps push the deviation just over the limit', () => {
        const outcome = fitShape(bumpy(0.14));
        expect(outcome).toMatchObject({ ok: false, reason: 'poor', exponent: 2 });
        const deviation = !outcome.ok && outcome.reason === 'poor' ? outcome.deviation : NaN;
        expect(deviation).toBeGreaterThan(MAX_FIT_DEVIATION);
        expect(deviation).toBeLessThan(MAX_FIT_DEVIATION + 0.006);
      });

      it('is a pentagon with hollow sides, and no circle, when there are five bumps', () => {
        // Five bumps of this depth put five corners where a regular pentagon has them. The
        // first version called this a circle (002 FR-061).
        const outcome = fitShape(bumpy(0.12, 5));
        expect(outcome).toMatchObject({ ok: false, reason: 'polygon', exponent: 1.8 });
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

    it('does not straighten a box that is not long, tilted beyond the limit', () => {
      const midBox = rectangle(box(100, 100, 120, 100));
      expect(fitShape(turned(midBox, 14))).toMatchObject({ ok: true, fit: { shape: 'rectangle' } });
      expect(fitShape(turned(midBox, 20))).toMatchObject({ ok: false, reason: 'poor' });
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
      // A triangle: no estimate, and a first reading far beyond hope. Turning it 3 degrees
      // back would read better, but is not tried.
      const thin: Vec[] = closed([
        { x: 0, y: 100 },
        { x: 60, y: 0 },
        { x: 120, y: 100 },
      ]);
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
        deviation: expect.closeTo(first.deviation, 12) as number,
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

// specs/002-recognition-gaps, User Story 2 (research R12): the polygon reading finds the
// hexagon and refuses a figure of five or more straight sides.
describe('fitShape: hexagons and other polygons', () => {
  const hexagon = flatHexagon(100, 100, 140, 70);
  const verdict = (outline: readonly Vec[]): string => {
    const outcome = fitShape(outline);
    return outcome.ok ? outcome.fit.shape : `refused: ${outcome.reason}`;
  };

  describe('a hexagon (FR-057)', () => {
    it('is recognized as Mermaid draws it, with what the exponent fit made of it', () => {
      const outcome = fitShape(closed(hexagon));
      expect(outcome).toMatchObject({ ok: true, fit: { shape: 'hexagon', exponent: 2.8 } });
      expect(outcome.ok && outcome.fit.deviation).toBeCloseTo(0.041, 3);
    });

    it.each([
      ['regular, with a point at the top', regularPolygon(6)],
      ['regular, with a flat top', regularPolygon(6, { phase: 0 })],
      ['long', flatHexagon(100, 100, 300, 80)],
      ['tall', flatHexagon(100, 100, 70, 120)],
      ['stretched', regularPolygon(6, { radius: 50, stretch: 2 })],
      ['small', flatHexagon(100, 100, 44, 30)],
    ])('is recognized when it is %s', (_name, corners) => {
      expect(verdict(closed(corners))).toBe('hexagon');
    });

    it.each([10, 20, 37, 45, 60, 90, 135, 200, 315])(
      'is recognized when it is turned by %i degrees',
      (degrees) => {
        expect(verdict(closed(turnedAbout(hexagon, { x: 170, y: 135 }, degrees)))).toBe('hexagon');
      },
    );

    it('is recognized even where the exponent fit finds nothing', () => {
      // Not long enough to show its tilt, and turned too far for the exponent fit.
      const wide = flatHexagon(100, 100, 145, 90, 30);
      const turned = closed(turnedAbout(wide, { x: 172.5, y: 145 }, 35));
      const outcome = fitShape(turned);
      expect(outcome).toMatchObject({ ok: true, fit: { shape: 'hexagon' } });
      expect(outcome.ok && outcome.fit.deviation).toBeGreaterThan(MAX_FIT_DEVIATION);
    });

    it('is recognized drawn backwards, with an overshoot, or with a gap', () => {
      expect(verdict(closed([...hexagon].reverse()))).toBe('hexagon');
      expect(verdict(along([...hexagon, hexagon[0]!, { x: 132.5, y: 100 }]))).toBe('hexagon');
      expect(verdict(along([...hexagon, { x: 113.92, y: 107.16 }]))).toBe('hexagon');
    });

    it('needs six corners: five or seven are a polygon that is no shape', () => {
      expect(HEXAGON_CORNERS).toBe(6);
      expect(verdict(closed(regularPolygon(5)))).toBe('refused: polygon');
      expect(verdict(closed(regularPolygon(7)))).toBe('refused: polygon');
    });

    it('needs every corner to turn the same way: an L shape has six corners too', () => {
      const lShape = [
        { x: 100, y: 100 },
        { x: 160, y: 100 },
        { x: 160, y: 160 },
        { x: 220, y: 160 },
        { x: 220, y: 220 },
        { x: 100, y: 220 },
      ];
      expect(verdict(closed(lShape))).toBe('refused: polygon');
    });

    it('needs every corner to turn by at least 30 degrees', () => {
      expect(HEXAGON_MIN_TURN_DEGREES).toBe(30);
      // In a box 120 px high, the outline turns at the two side points by twice the angle
      // whose tangent is the inset over 60: 31 degrees for 16.64 px, 29 degrees for 15.52 px.
      expect(verdict(closed(flatHexagon(100, 100, 4 * 16.64, 120)))).toBe('hexagon');
      const shallow = closed(flatHexagon(100, 100, 4 * 15.52, 120));
      expect(readPolygon(shallow).corners).toHaveLength(6);
      expect(verdict(shallow)).not.toBe('hexagon');
    });

    it('may have sides that bow a little, but not ones that bow like a circle', () => {
      const regular = regularPolygon(6);
      expect(verdict(unevenPolygon(regular, { bow: 1 }))).toBe('hexagon');
      expect(verdict(unevenPolygon(regular, { bow: -2 }))).toBe('hexagon');
      // Sides that bow out by 2 px of 60 are past the limit for straight sides.
      expect(verdict(unevenPolygon(regular, { bow: 2 }))).toBe('circle');
      expect(verdict(unevenPolygon(regular, { bow: 4 }))).toBe('circle');
    });

    it('may have sides that ripple, until the polygon is too far from the outline', () => {
      const regular = regularPolygon(6);
      expect(verdict(unevenPolygon(regular, { ripple: 4 }))).toBe('hexagon');
      expect(readPolygon(unevenPolygon(regular, { ripple: 5 })).residual).toBeGreaterThan(0.04);
      expect(verdict(unevenPolygon(regular, { ripple: 5 }))).toBe('circle');
    });
  });

  describe('a polygon that is none of the shapes (FR-061)', () => {
    it.each([5, 7, 8, 9])(
      'is refused when it has %i straight sides, where the first version saw a circle',
      (sides) => {
        const outcome = fitShape(closed(regularPolygon(sides)));
        expect(outcome).toMatchObject({ ok: false, reason: 'polygon' });
        // What the exponent fit made of it is kept for diagnosis: a circle that fits.
        const fitted = !outcome.ok && outcome.reason === 'polygon' ? outcome : null;
        expect(classifyExponent(fitted!.exponent)).toBe('circle');
        expect(fitted!.deviation).toBeLessThan(MAX_FIT_DEVIATION);
      },
    );

    it.each([0, 20, 36, 90])('is refused when it is turned by %i degrees', (degrees) => {
      const octagon = turnedAbout(regularPolygon(8), { x: 200, y: 200 }, degrees);
      expect(verdict(closed(octagon))).toBe('refused: polygon');
    });

    it('is refused when it is stretched', () => {
      expect(verdict(closed(regularPolygon(8, { stretch: 1.6, phase: 22.5 })))).toBe(
        'refused: polygon',
      );
    });

    it('needs five corners or more', () => {
      expect(REFUSED_POLYGON_MIN_CORNERS).toBe(5);
      // A triangle and a kite are straight-sided too, and are left to the exponent fit.
      expect(verdict(closed(regularPolygon(3)))).toBe('refused: poor');
      expect(verdict(closed(regularPolygon(4)))).toBe('diamond');
    });

    it('needs straight sides: a pentagon whose sides bow out far enough is a circle', () => {
      const pentagon = regularPolygon(5);
      expect(verdict(unevenPolygon(pentagon, { bow: 1.4 }))).toBe('refused: polygon');
      expect(verdict(unevenPolygon(pentagon, { bow: 1.6 }))).toBe('circle');
      expect(verdict(unevenPolygon(pentagon, { bow: -3 }))).toBe('refused: polygon');
    });

    it('has to explain the outline clearly better than the exponent fit does', () => {
      expect(POLYGON_WINS_RATIO).toBe(0.75);
      const octagon = regularPolygon(8);
      const share = (ripple: number): number => {
        const outline = unevenPolygon(octagon, { ripple });
        const outcome = fitShape(outline);
        const deviation = outcome.ok ? outcome.fit.deviation : NaN;
        return readPolygon(outline).residual / deviation;
      };
      // Rippling sides are still straight on average, but the polygon misses them more and more.
      expect(verdict(unevenPolygon(octagon, { ripple: 2 }))).toBe('refused: polygon');
      expect(verdict(unevenPolygon(octagon, { ripple: 2.5 }))).toBe('circle');
      expect(isStraightSided(readPolygon(unevenPolygon(octagon, { ripple: 2.5 })))).toBe(true);
      expect(share(2.5)).toBeGreaterThan(POLYGON_WINS_RATIO);
      expect(share(2.5)).toBeLessThan(POLYGON_WINS_RATIO + 0.02);
    });

    it('has to turn about evenly at its corners', () => {
      expect(REFUSED_POLYGON_MIN_TURN_SHARE).toBe(0.7);
      // A square of 200 px whose top side is raised in the middle has five corners. Turning
      // alike they would turn by 72 degrees each; 0.7 of that is 50.4 degrees.
      const roofed = (degrees: number): Vec[] => {
        const rise = 100 * Math.tan(radians(degrees / 2));
        return closed([
          { x: 100, y: 300 },
          { x: 100, y: 100 },
          { x: 200, y: 100 - rise },
          { x: 300, y: 100 },
          { x: 300, y: 300 },
        ]);
      };
      expect(readPolygon(roofed(30)).corners).toHaveLength(5);
      expect(isStraightSided(readPolygon(roofed(30)))).toBe(true);
      // A shallow roof is a corner that a wobbling side could have: the first version's
      // verdict stands.
      expect(verdict(roofed(30))).toBe('rounded');
      expect(verdict(roofed(49))).not.toBe('refused: polygon');
      expect(verdict(roofed(52))).toBe('refused: polygon');
      expect(verdict(roofed(70))).toBe('refused: polygon');
    });
  });

  describe('everything else keeps the verdict of the first version (FR-062)', () => {
    it.each<[string, Vec[], string]>([
      ['a circle', ellipseOutline(60, 60), 'circle'],
      ['a wide ellipse', ellipseOutline(90, 45), 'circle'],
      ['a tall ellipse', ellipseOutline(45, 90), 'circle'],
      ['a rounded rectangle', roundedOutline(140, 70, 17.5), 'rounded'],
      ['a large rounded rectangle', roundedOutline(200, 120, 30), 'rounded'],
      ['a rounded rectangle with large corners', roundedOutline(200, 120, 40), 'rounded'],
      ['a square with large round corners', roundedOutline(240, 240, 80), 'rounded'],
      ['a rounded square', roundedOutline(100, 100, 25), 'rounded'],
      ['a square', closed(regularPolygon(4, { phase: 45 })), 'rectangle'],
      ['a diamond', closed(regularPolygon(4, { stretch: 1.5 })), 'diamond'],
    ])('for %s', (_name, outline, shape) => {
      expect(verdict(outline)).toBe(shape);
    });

    it('for a rectangle with a corner cut off: the short side says it is no polygon', () => {
      const cut = closed([
        { x: 100, y: 100 },
        { x: 188, y: 100 },
        { x: 200, y: 112 },
        { x: 200, y: 200 },
        { x: 100, y: 200 },
      ]);
      expect(readPolygon(cut).corners).toHaveLength(5);
      expect(isStraightSided(readPolygon(cut))).toBe(false);
      expect(verdict(cut)).toBe('rectangle');
    });

    it('for the figures of four straight sides that the exponent fit refuses', () => {
      const trapezoid = [
        { x: 135, y: 100 },
        { x: 205, y: 100 },
        { x: 240, y: 170 },
        { x: 100, y: 170 },
      ];
      const parallelogram = [
        { x: 135, y: 100 },
        { x: 275, y: 100 },
        { x: 240, y: 170 },
        { x: 100, y: 170 },
      ];
      expect(verdict(closed(trapezoid))).toBe('refused: poor');
      expect(verdict(closed(parallelogram))).toBe('refused: poor');
    });

    it('never makes a circle of three or four straight sides (FR-061)', () => {
      // The exponent fit does not take a triangle or a four-sided figure for a circle, so no
      // rule is needed for them. Seeded figures with corners at random angles and distances.
      const rng = createRng(61);
      let fitted = 0;
      for (let i = 0; i < 600; i++) {
        const sides = 3 + (i % 2);
        const angles = Array.from({ length: sides }, () => rng() * 360).sort((a, b) => a - b);
        const corners = angles.map((angle) => {
          const reach = 40 + rng() * 40;
          return {
            x: 200 + reach * Math.cos(radians(angle)),
            y: 200 + reach * Math.sin(radians(angle)),
          };
        });
        const outcome = fitShape(closed(corners));
        if (outcome.ok) {
          fitted++;
          expect(outcome.fit.shape, JSON.stringify(corners)).not.toBe('circle');
          expect(outcome.fit.shape, JSON.stringify(corners)).not.toBe('hexagon');
        }
      }
      expect(fitted).toBeGreaterThan(0);
    });
  });

  describe('simulated hand-drawn outlines', () => {
    const hand = { jitter: 1 };

    it('recognizes hexagons drawn by a steady hand, whichever corner they start at', () => {
      const rng = createRng(6);
      let recognized = 0;
      for (let start = 0; start < 6; start++) {
        for (const size of [
          box(100, 100, 140, 70),
          box(100, 100, 100, 100),
          box(80, 80, 220, 80),
        ]) {
          const [stroke] = sketchHexagon(rng, size, { ...hand, start });
          recognized += verdict(stroke!) === 'hexagon' ? 1 : 0;
        }
      }
      expect(recognized).toBeGreaterThanOrEqual(17);
    });

    it('never makes a node of a pentagon, a heptagon or an octagon drawn by a steady hand', () => {
      const rng = createRng(8);
      for (const sides of [5, 7, 8]) {
        for (let start = 0; start < sides; start++) {
          const corners = regularPolygon(sides, { radius: 55 });
          const [stroke] = sketchPolygon(rng, corners, { ...hand, start });
          expect(verdict(stroke!), `${String(sides)} sides from corner ${String(start)}`).toMatch(
            /^refused/,
          );
        }
      }
    });
  });
});

// specs/002-recognition-gaps, User Story 4 (research R14): a long shape shows which way it is
// turned and is read at any angle; its box is the box of the outline straightened.
describe('fitShape: long shapes at any angle', () => {
  const LONG = box(100, 160, 200, 80);
  const MIDDLE = { x: 200, y: 200 };
  const figures: Record<string, { outline: Vec[]; exponent: number; shape: string }> = {
    rectangle: { outline: rectangle(LONG), exponent: Infinity, shape: 'rectangle' },
    'rounded rectangle': { outline: roundedRectangle(LONG, 20), exponent: 5, shape: 'rounded' },
    ellipse: { outline: ellipse(LONG), exponent: 2, shape: 'circle' },
    diamond: { outline: diamond(LONG), exponent: 1, shape: 'diamond' },
    hexagon: { outline: closed(flatHexagon(100, 160, 200, 80)), exponent: 3, shape: 'hexagon' },
  };
  const cases = Object.entries(figures).flatMap(([name, figure]) =>
    [30, 45, 60, 120, -30, -45, -70, 200].map((degrees) => ({ name, degrees, ...figure })),
  );

  /** The box, 200 by 80 about the middle, lying or standing. */
  const expectBox = (bounds: Bounds, lying: boolean): void => {
    const [width, height] = lying ? [200, 80] : [80, 200];
    expect(Math.abs(bounds.width - width)).toBeLessThan(0.5);
    expect(Math.abs(bounds.height - height)).toBeLessThan(0.5);
    expect(Math.abs(bounds.x + bounds.width / 2 - MIDDLE.x)).toBeLessThan(0.5);
    expect(Math.abs(bounds.y + bounds.height / 2 - MIDDLE.y)).toBeLessThan(0.5);
  };

  it.each(cases)(
    'reads a long $name turned by $degrees degrees as it reads it upright (FR-067)',
    ({ outline, degrees, exponent, shape }) => {
      const upright = fitShape(outline);
      expect(upright).toMatchObject({ ok: true, fit: { shape, exponent, straightened: null } });
      const outcome = fitShape(turned(outline, degrees));
      expect(outcome).toMatchObject({ ok: true, fit: { shape, exponent } });
      if (!outcome.ok || !upright.ok) {
        throw new Error('not recognized');
      }
      expect(outcome.fit.deviation).toBeCloseTo(upright.fit.deviation, 2);
    },
  );

  it.each(cases)(
    'gives a long $name turned by $degrees degrees its own length and width, about its middle (FR-069)',
    ({ outline, degrees }) => {
      const outcome = fitShape(turned(outline, degrees));
      if (!outcome.ok || outcome.fit.straightened === null) {
        throw new Error('not straightened');
      }
      const { bounds, pivot } = outcome.fit.straightened;
      expect(pivot.x).toBeCloseTo(MIDDLE.x, 6);
      expect(pivot.y).toBeCloseTo(MIDDLE.y, 6);
      // Along whichever of horizontal and vertical the long side was nearer to.
      const fromHorizontal = Math.abs(((((degrees + 90) % 180) + 180) % 180) - 90);
      expectBox(bounds, fromHorizontal <= 45);
    },
  );

  it.each([
    [30, 30],
    [44, 44],
    [60, -30],
    [120, 30],
    [-30, -30],
    [-70, 20],
    [45, 45],
    [-45, -45],
    [135, -45],
    [200, 20],
  ])('reports the tilt of a long rectangle turned by %i degrees as %i', (by, expected) => {
    const outcome = fitShape(turned(figures.rectangle!.outline, by));
    expect(outcome.ok && degrees(outcome.fit.tilt)).toBeCloseTo(expected, 0);
  });

  it('lays a long shape at 45 degrees exactly, either way, horizontally', () => {
    for (const { outline } of Object.values(figures)) {
      for (const by of [45, -45, 135, -135]) {
        const outcome = fitShape(turned(outline, by));
        if (!outcome.ok || outcome.fit.straightened === null) {
          throw new Error('not straightened');
        }
        expect(Math.abs(degrees(outcome.fit.tilt))).toBeCloseTo(45, 0);
        expectBox(outcome.fit.straightened.bounds, true);
      }
    }
    // A degree further and it is nearer to the vertical.
    const further = fitShape(turned(figures.ellipse!.outline, 46));
    expect(further.ok && degrees(further.fit.tilt)).toBeCloseTo(-44, 6);
    expectBox((further.ok ? further.fit.straightened?.bounds : undefined) ?? LONG, false);
  });

  it('measures a hexagon by its long axis, not by the tilt the exponent fit liked best', () => {
    // The exponent fit reads this one best 1.5 degrees off, which would make the box 3 px
    // too high.
    const outcome = fitShape(turned(closed(flatHexagon(100, 165, 140, 70)), 30));
    if (!outcome.ok || outcome.fit.straightened === null) {
      throw new Error('not straightened');
    }
    expect(degrees(outcome.fit.tilt)).toBeCloseTo(30, 1);
    expect(Math.abs(outcome.fit.straightened.bounds.height - 70)).toBeLessThan(0.5);
    expect(Math.abs(outcome.fit.straightened.bounds.width - 140)).toBeLessThan(0.5);
  });

  it('measures the other shapes by the tilt at which they read straightest', () => {
    // A rectangle of which one long side sags: its long axis is 1 degree off its sides.
    const sagging = closed([
      { x: 100, y: 160 },
      { x: 300, y: 160 },
      { x: 300, y: 240 },
      { x: 200, y: 247 },
      { x: 100, y: 240 },
    ]);
    const outcome = fitShape(turned(sagging, 30));
    if (!outcome.ok) {
      throw new Error('not recognized');
    }
    const sampled = resample(turned(sagging, 30), FIT_SAMPLES);
    const offset = degrees(outcome.fit.tilt - estimateTilt(sampled));
    expect([-3, -1.5, 0, 1.5, 3].some((tried) => Math.abs(tried - offset) < 1e-9)).toBe(true);
    const straight = turned(turned(sagging, 30), -degrees(outcome.fit.tilt));
    expect(outcome.fit.straightened?.bounds.width).toBeCloseTo(boundsOf(straight).width, 6);
    expect(outcome.fit.straightened?.bounds.height).toBeCloseTo(boundsOf(straight).height, 6);
  });

  describe('where the box of the outline as drawn is kept', () => {
    it('is up to the tilt allowed to any shape', () => {
      const within = fitShape(turned(figures.ellipse!.outline, MAX_TILT_DEGREES - 0.2));
      expect(within).toMatchObject({ ok: true, fit: { shape: 'circle', straightened: null } });
      expect(within.ok && degrees(within.fit.tilt)).toBeCloseTo(MAX_TILT_DEGREES - 0.2, 6);
      const beyond = fitShape(turned(figures.ellipse!.outline, MAX_TILT_DEGREES + 0.2));
      expect(beyond).toMatchObject({ ok: true, fit: { shape: 'circle' } });
      expect(beyond.ok && beyond.fit.straightened).not.toBeNull();
      const other = fitShape(turned(figures.ellipse!.outline, -MAX_TILT_DEGREES - 0.2));
      expect(other.ok && other.fit.straightened).not.toBeNull();
    });

    it('is for every shape that is upright', () => {
      for (const { outline } of Object.values(figures)) {
        const outcome = fitShape(outline);
        expect(outcome).toMatchObject({ ok: true, fit: { straightened: null } });
        expect(outcome.ok && degrees(outcome.fit.tilt)).toBeCloseTo(0, 0);
      }
    });
  });

  describe('a shape that is not long (FR-068)', () => {
    it('is a diamond when it is a square on its corner', () => {
      const square = rectangle(box(150, 150, 100, 100));
      expect(fitShape(turned(square, 45))).toMatchObject({
        ok: true,
        fit: { shape: 'diamond', exponent: 1, straightened: null },
      });
    });

    it.each([20, 25, 65, 70])('is refused when it is a square turned by %i degrees', (by) => {
      expect(fitShape(turned(rectangle(box(150, 150, 100, 100)), by))).toMatchObject({
        ok: false,
        reason: 'poor',
      });
    });

    it('is read at an angle from about one and a half times as long as wide', () => {
      const turnedBox = (width: number): Vec[] => turned(rectangle(box(100, 100, width, 100)), 30);
      expect(fitShape(turnedBox(120))).toMatchObject({ ok: false, reason: 'poor' });
      expect(fitShape(turnedBox(140))).toMatchObject({ ok: false, reason: 'poor' });
      expect(fitShape(turnedBox(155))).toMatchObject({ ok: true, fit: { shape: 'rectangle' } });
      expect(fitShape(turnedBox(200))).toMatchObject({ ok: true, fit: { shape: 'rectangle' } });
    });

    it('keeps its box as drawn when it is a hexagon at any angle', () => {
      const outcome = fitShape(closed(regularPolygon(6, { phase: 40 })));
      expect(outcome).toMatchObject({ ok: true, fit: { shape: 'hexagon', straightened: null } });
    });
  });

  describe('simulated hands', () => {
    const drawnAt = (
      sketch: (rng: ReturnType<typeof createRng>, tilt: number) => readonly (readonly Vec[])[],
    ): string[] => {
      const verdicts: string[] = [];
      for (const tilt of [30, 45, 60, 120]) {
        for (let seed = 1; seed <= 6; seed++) {
          const outcome = fitShape(sketch(createRng(seed * 31 + tilt), tilt)[0]!);
          verdicts.push(outcome.ok ? outcome.fit.shape : outcome.reason);
        }
      }
      return verdicts;
    };
    const all = (shape: string): string[] => Array.from({ length: 24 }, () => shape);
    const long = box(100, 160, 200, 80);

    it('reads every long rectangle drawn at an angle', () => {
      expect(drawnAt((rng, tilt) => sketchRectangle(rng, long, { tilt }))).toEqual(
        all('rectangle'),
      );
    });

    it('reads every long rounded rectangle drawn at an angle', () => {
      expect(drawnAt((rng, tilt) => sketchRounded(rng, long, 20, { tilt }))).toEqual(
        all('rounded'),
      );
    });

    it('reads every long ellipse drawn at an angle', () => {
      expect(drawnAt((rng, tilt) => sketchEllipse(rng, long, { tilt }))).toEqual(all('circle'));
    });

    it('reads every long diamond drawn at an angle', () => {
      expect(drawnAt((rng, tilt) => sketchDiamond(rng, long, { tilt }))).toEqual(all('diamond'));
    });

    it('reads every long hexagon drawn at an angle', () => {
      expect(drawnAt((rng, tilt) => sketchHexagon(rng, long, { tilt }))).toEqual(all('hexagon'));
    });
  });
});
