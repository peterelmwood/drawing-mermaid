import { describe, expect, it } from 'vitest';
import type { Vec } from '../../../src/core/geometry';
import {
  isStraightSided,
  readPolygon,
  type PolygonReading,
} from '../../../src/core/recognition/polygon';
import {
  STRAIGHT_MAX_NEXT_SIDE_ROUNDNESS,
  STRAIGHT_MAX_RESIDUAL,
  STRAIGHT_MAX_ROUNDNESS,
  STRAIGHT_MAX_SIDE_ROUNDNESS,
  STRAIGHT_MIN_SIDE_RATIO,
} from '../../../src/core/recognition/thresholds';
import {
  along,
  closed,
  ellipseOutline,
  flatHexagon,
  regularPolygon,
  roundedOutline,
  turnedAbout,
  unevenPolygon,
} from '../../support/figures';

/** The corners rounded to a tenth of a pixel, in the order of their place around the middle. */
function placed(corners: readonly Vec[]): string[] {
  return corners
    .map((corner) => `${corner.x.toFixed(1)},${corner.y.toFixed(1)}`.replaceAll('-0.0', '0.0'))
    .sort();
}

/** Expects a reading of exactly straight sides: nothing bows and nothing is off the polygon. */
function expectExact(reading: PolygonReading): void {
  expect(reading.roundness).toBeCloseTo(0, 6);
  expect(reading.sideRoundness).toBeCloseTo(0, 6);
  expect(reading.nextSideRoundness).toBeCloseTo(0, 6);
  expect(reading.residual).toBeCloseTo(0, 6);
}

const square = [
  { x: 100, y: 100 },
  { x: 220, y: 100 },
  { x: 220, y: 220 },
  { x: 100, y: 220 },
];
const lShape = [
  { x: 100, y: 100 },
  { x: 160, y: 100 },
  { x: 160, y: 160 },
  { x: 220, y: 160 },
  { x: 220, y: 220 },
  { x: 100, y: 220 },
];
const hexagon = flatHexagon(100, 100, 140, 70);

/** A box with its top-left corner at (100, 100) and one corner cut off, `cut` pixels along each side. */
const cutBox = (width: number, height: number, cut: number): Vec[] =>
  closed([
    { x: 100, y: 100 },
    { x: 100 + width - cut, y: 100 },
    { x: 100 + width, y: 100 + cut },
    { x: 100 + width, y: 100 + height },
    { x: 100, y: 100 + height },
  ]);

describe('readPolygon', () => {
  describe('regular polygons', () => {
    it.each([3, 4, 5, 6, 7, 8])('finds the %i corners where they are', (sides) => {
      const corners = regularPolygon(sides);
      const reading = readPolygon(closed(corners));
      expect(placed(reading.corners)).toEqual(placed(corners));
      expectExact(reading);
      expect(reading.sideRatio).toBeCloseTo(1, 6);
      expect(reading.sameTurn).toBe(true);
      expect(reading.smallestTurn).toBeCloseTo(360 / sides, 4);
      expect(isStraightSided(reading)).toBe(true);
    });

    it('gives the corners in the order the outline goes through them', () => {
      const corners = regularPolygon(5);
      const found = readPolygon(closed(corners)).corners;
      const first = corners.findIndex(
        (corner) => Math.hypot(corner.x - found[0]!.x, corner.y - found[0]!.y) < 0.1,
      );
      expect(first).toBeGreaterThanOrEqual(0);
      found.forEach((corner, index) => {
        const meant = corners[(first + index) % corners.length]!;
        expect(corner.x).toBeCloseTo(meant.x, 6);
        expect(corner.y).toBeCloseTo(meant.y, 6);
      });
    });
  });

  describe('hexagons', () => {
    it('reads the hexagon that Mermaid draws: two long sides and four short ones', () => {
      const reading = readPolygon(closed(hexagon));
      expect(placed(reading.corners)).toEqual(placed(hexagon));
      expectExact(reading);
      // The long sides are 105 px and the slanted ones 39.13 px: the mean is 61.09.
      expect(reading.sideRatio).toBeCloseTo(39.131 / 61.087, 4);
      // The outline turns by 63.43 degrees at the four corners and by 53.13 at the two points.
      expect(reading.smallestTurn).toBeCloseTo(53.13, 2);
      expect(reading.sameTurn).toBe(true);
    });

    it('reads a regular hexagon stretched to twice its width', () => {
      const corners = regularPolygon(6, { radius: 50, stretch: 2 });
      const reading = readPolygon(closed(corners));
      expect(placed(reading.corners)).toEqual(placed(corners));
      expectExact(reading);
      expect(reading.sideRatio).toBeCloseTo(0.6514, 4);
      expect(reading.smallestTurn).toBeCloseTo(32.2, 1);
    });

    it.each([15, 37, 90, 200])('reads the same when the hexagon is turned by %i degrees', (by) => {
      const upright = readPolygon(closed(hexagon));
      const corners = turnedAbout(hexagon, { x: 170, y: 135 }, by);
      const reading = readPolygon(closed(corners));
      expect(placed(reading.corners)).toEqual(placed(corners));
      expectExact(reading);
      expect(reading.sideRatio).toBeCloseTo(upright.sideRatio, 6);
      expect(reading.smallestTurn).toBeCloseTo(upright.smallestTurn, 6);
      expect(reading.sameTurn).toBe(true);
    });

    it('reads the same wherever the drawing began and whichever way it went', () => {
      const fromAnotherCorner = closed([...hexagon.slice(3), ...hexagon.slice(0, 3)]);
      const backwards = closed([...hexagon].reverse());
      const fromTheMiddleOfASide = along([
        { x: 170, y: 100 },
        ...hexagon.slice(1),
        hexagon[0]!,
        { x: 170, y: 100 },
      ]);
      for (const outline of [fromAnotherCorner, backwards, fromTheMiddleOfASide]) {
        const reading = readPolygon(outline);
        expect(placed(reading.corners)).toEqual(placed(hexagon));
        expectExact(reading);
        expect(reading.sameTurn).toBe(true);
        expect(reading.smallestTurn).toBeCloseTo(53.13, 2);
      }
    });

    it('leaves out what is drawn past the start', () => {
      const overshoot = along([...hexagon, hexagon[0]!, { x: hexagon[0]!.x + 15, y: 100 }]);
      const reading = readPolygon(overshoot);
      expect(placed(reading.corners)).toEqual(placed(hexagon));
      expectExact(reading);
    });

    it('ends at the first of two places equally near the start', () => {
      // The outline stops 10 px short of its start, then jumps to a place 10 px past it.
      const outline = [...along([...square, { x: 100, y: 110 }]), { x: 110, y: 100 }];
      const reading = readPolygon(outline);
      expect(placed(reading.corners)).toEqual(placed(square));
      expectExact(reading);
    });

    it('closes an outline that stops short of its start', () => {
      // Stops 8 px before the first corner, on the last slanted side.
      const gap = along([...hexagon, { x: hexagon[0]!.x - 3.58, y: hexagon[0]!.y + 7.16 }]);
      const reading = readPolygon(gap);
      expect(placed(reading.corners)).toEqual(placed(hexagon));
      expectExact(reading);
    });
  });

  describe('round figures', () => {
    it('reads a circle as eight bowed sides', () => {
      const reading = readPolygon(ellipseOutline(60, 60));
      expect(reading.corners).toHaveLength(8);
      expect(reading.roundness).toBeCloseTo(0.0401, 3);
      expect(reading.sideRoundness).toBeCloseTo(0.0539, 3);
      // Every side bows alike.
      expect(reading.nextSideRoundness).toBeCloseTo(0.0539, 3);
      expect(reading.residual).toBeCloseTo(0.0194, 3);
      expect(reading.sideRatio).toBeCloseTo(1, 2);
      expect(reading.sameTurn).toBe(true);
      expect(reading.smallestTurn).toBeCloseTo(45, 0);
      expect(isStraightSided(reading)).toBe(false);
    });

    it.each([
      ['wide', 90, 45],
      ['tall', 45, 90],
    ])('reads a %s ellipse as six bowed sides', (_name, radiusX, radiusY) => {
      const reading = readPolygon(ellipseOutline(radiusX, radiusY));
      expect(reading.corners).toHaveLength(6);
      expect(reading.roundness).toBeCloseTo(0.0639, 3);
      expect(reading.sideRoundness).toBeCloseTo(0.067, 3);
      expect(reading.residual).toBeCloseTo(0.0335, 3);
      expect(reading.sideRatio).toBeCloseTo(0.7486, 3);
      expect(isStraightSided(reading)).toBe(false);
    });

    it('reads a rounded rectangle as eight sides, four of them short and bowed', () => {
      const reading = readPolygon(roundedOutline(140, 70, 17.5));
      expect(reading.corners).toHaveLength(8);
      // The long straight sides keep the mean low; the corners show in the other two numbers.
      expect(reading.roundness).toBeCloseTo(0.0041, 3);
      expect(reading.sideRoundness).toBeCloseTo(0.0562, 3);
      // Four sides bow, so the one that bows most is not alone.
      expect(reading.nextSideRoundness).toBeCloseTo(0.0562, 3);
      expect(reading.sideRatio).toBeCloseTo(0.3156, 3);
      expect(reading.smallestTurn).toBeCloseTo(34.9, 1);
      expect(isStraightSided(reading)).toBe(false);
    });

    it.each([
      ['200 by 120 with corners of 30', 200, 120, 30, 0.0521, 0.355],
      ['200 by 120 with corners of 40', 200, 120, 40, 0.0559, 0.478],
      ['240 by 240 with corners of 80', 240, 240, 80, 0.0431, 0.701],
    ])(
      'is not taken in by a rounded rectangle of %s, whose short sides are long enough',
      (_name, width, height, radius, bow, ratio) => {
        const reading = readPolygon(roundedOutline(width, height, radius));
        expect(reading.corners).toHaveLength(8);
        expect(reading.sideRatio).toBeCloseTo(ratio, 2);
        expect(reading.sideRatio).toBeGreaterThanOrEqual(STRAIGHT_MIN_SIDE_RATIO);
        expect(reading.sideRoundness).toBeCloseTo(bow, 3);
        expect(reading.sideRoundness).toBeLessThan(STRAIGHT_MAX_SIDE_ROUNDNESS);
        // Only the second side that bows says that this is no octagon.
        expect(reading.nextSideRoundness).toBeCloseTo(bow, 3);
        expect(isStraightSided(reading)).toBe(false);
      },
    );

    it('reads a square with large round corners as four bowed sides', () => {
      const reading = readPolygon(roundedOutline(100, 100, 25));
      expect(reading.corners).toHaveLength(4);
      expect(reading.roundness).toBeCloseTo(0.0431, 3);
      expect(reading.sideRoundness).toBeCloseTo(0.0237, 3);
      expect(reading.residual).toBeCloseTo(0.0204, 3);
      expect(isStraightSided(reading)).toBe(false);
    });
  });

  describe('sides that are not straight', () => {
    const pentagon = regularPolygon(5);

    it('measures how far the sides bow outwards', () => {
      const reading = readPolygon(unevenPolygon(pentagon, { bow: 2 }));
      expect(reading.corners).toHaveLength(5);
      expect(reading.roundness).toBeCloseTo(0.0188, 3);
      expect(reading.sideRoundness).toBeCloseTo(0.0145, 3);
      expect(reading.nextSideRoundness).toBeCloseTo(0.0142, 3);
      expect(reading.nextSideRoundness).toBeLessThanOrEqual(reading.sideRoundness);
      expect(reading.residual).toBeCloseTo(0.0095, 3);
    });

    it('measures sides that bow inwards as less than straight, and no side as bowing out', () => {
      const reading = readPolygon(unevenPolygon(pentagon, { bow: -3 }));
      expect(reading.corners).toHaveLength(5);
      expect(reading.roundness).toBeCloseTo(-0.0294, 3);
      expect(reading.sideRoundness).toBe(0);
      expect(reading.nextSideRoundness).toBe(0);
      expect(reading.residual).toBeCloseTo(0.0154, 3);
    });

    it('tells one side that bows from two', () => {
      // A square of 200 px whose top side is raised by 23 px in the middle, too little to be
      // a corner: that side bows, and no other does.
      const one = readPolygon(
        closed([
          { x: 100, y: 300 },
          { x: 100, y: 100 },
          { x: 200, y: 77 },
          { x: 300, y: 100 },
          { x: 300, y: 300 },
        ]),
      );
      expect(one.corners).toHaveLength(4);
      expect(one.sideRoundness).toBeGreaterThan(0.05);
      expect(one.nextSideRoundness).toBeLessThan(0.005);
      // The same with the bottom side lowered by 12 px in the middle.
      const two = readPolygon(
        closed([
          { x: 100, y: 300 },
          { x: 100, y: 100 },
          { x: 200, y: 77 },
          { x: 300, y: 100 },
          { x: 300, y: 300 },
          { x: 200, y: 312 },
        ]),
      );
      expect(two.corners).toHaveLength(4);
      expect(two.sideRoundness).toBeCloseTo(one.sideRoundness, 2);
      expect(two.nextSideRoundness).toBeGreaterThan(0.02);
      expect(two.nextSideRoundness).toBeLessThan(two.sideRoundness);
    });

    it('does not take a ripple for a bow', () => {
      const reading = readPolygon(unevenPolygon(pentagon, { ripple: 3 }));
      expect(reading.corners).toHaveLength(5);
      expect(Math.abs(reading.roundness)).toBeLessThan(0.002);
      expect(reading.sideRoundness).toBeLessThan(0.01);
      // The ripple shows as distance from the polygon instead.
      expect(reading.residual).toBeCloseTo(0.0323, 3);
    });
  });

  describe('other figures', () => {
    it('reads an L shape as six corners that do not all turn the same way', () => {
      const reading = readPolygon(closed(lShape));
      expect(placed(reading.corners)).toEqual(placed(lShape));
      expectExact(reading);
      expect(reading.sameTurn).toBe(false);
      expect(reading.smallestTurn).toBeCloseTo(90, 4);
      expect(reading.sideRatio).toBeCloseTo(0.75, 4);
    });

    it('reads a star as ten corners', () => {
      const star = Array.from({ length: 10 }, (_, i) => {
        const radius = i % 2 === 0 ? 70 : 28;
        const angle = -Math.PI / 2 + (Math.PI * i) / 5;
        return { x: 200 + radius * Math.cos(angle), y: 160 + radius * Math.sin(angle) };
      });
      const reading = readPolygon(closed(star));
      expect(placed(reading.corners)).toEqual(placed(star));
      expect(reading.sameTurn).toBe(false);
    });

    it('reads a rectangle with its sides in proportion', () => {
      const reading = readPolygon(
        closed([
          { x: 100, y: 100 },
          { x: 240, y: 100 },
          { x: 240, y: 170 },
          { x: 100, y: 170 },
        ]),
      );
      expect(reading.corners).toHaveLength(4);
      expect(reading.sideRatio).toBeCloseTo(70 / 105, 4);
      expect(reading.smallestTurn).toBeCloseTo(90, 4);
    });
  });

  describe('what counts as a corner', () => {
    /** A square of 200 px with its top side raised in the middle, turning by `degrees` there. */
    const roofed = (degrees: number): Vec[] => {
      const rise = 100 * Math.tan(((degrees / 2) * Math.PI) / 180);
      return closed([
        { x: 100, y: 300 },
        { x: 100, y: 100 },
        { x: 200, y: 100 - rise },
        { x: 300, y: 100 },
        { x: 300, y: 300 },
      ]);
    };

    it('does not count a place where the outline turns by less than 28 degrees', () => {
      const reading = readPolygon(roofed(27));
      expect(reading.corners).toHaveLength(4);
      // The raised side is then a side that bows.
      expect(reading.sideRoundness).toBeCloseTo(0.0533, 3);
    });

    it('counts a place where the outline turns by a little more', () => {
      const reading = readPolygon(roofed(30));
      expect(reading.corners).toHaveLength(5);
      expect(reading.smallestTurn).toBeCloseTo(30, 1);
      expectExact(reading);
    });

    const cutCorner = (size: number, cut: number): Vec[] => cutBox(size, size, cut);

    it('takes two corners closer together than 14% of the shorter side for one', () => {
      // A cut of 9 px is 12.7 px long; 14% of 100 px is 14 px.
      const reading = readPolygon(cutCorner(100, 9));
      expect(reading.corners).toHaveLength(4);
      expect(reading.smallestTurn).toBeCloseTo(90, 1);
    });

    it('keeps two corners that are further apart than that', () => {
      // A cut of 12 px is 17 px long.
      const reading = readPolygon(cutCorner(100, 12));
      expect(reading.corners).toHaveLength(5);
      expect(reading.smallestTurn).toBeCloseTo(45, 4);
      expect(reading.sideRatio).toBeCloseTo(0.2159, 3);
    });

    it('takes corners closer together than 8 px for one, however small the figure', () => {
      // On a square of 40 px, 14% is 5.6 px: the 8 px decide. A cut of 5 px is 7.1 px long,
      // and far enough off the square's corner for the outline to show both of its ends.
      const reading = readPolygon(cutCorner(40, 5));
      expect(placed(reading.corners)).toEqual([
        '100.0,100.0',
        '100.0,140.0',
        '140.0,100.0',
        '140.0,140.0',
      ]);
      // A cut of 6 px is 8.5 px long.
      expect(readPolygon(cutCorner(40, 6)).corners).toHaveLength(5);
    });

    it('merges every pair of corners that are close together, not only the first', () => {
      // The 40 px square with two corners cut off by 5 px.
      const reading = readPolygon(
        closed([
          { x: 100, y: 100 },
          { x: 135, y: 100 },
          { x: 140, y: 105 },
          { x: 140, y: 135 },
          { x: 135, y: 140 },
          { x: 100, y: 140 },
        ]),
      );
      expect(placed(reading.corners)).toEqual([
        '100.0,100.0',
        '100.0,140.0',
        '140.0,100.0',
        '140.0,140.0',
      ]);
    });

    it('keeps two corners that are exactly 8 px apart', () => {
      const thin = [
        { x: 100, y: 100 },
        { x: 156, y: 100 },
        { x: 156, y: 108 },
        { x: 100, y: 108 },
      ];
      const reading = readPolygon(closed(thin));
      expect(placed(reading.corners)).toEqual(placed(thin));
      expect(reading.sideRatio).toBeCloseTo(0.25, 6);
    });

    it('stops when two corners are left', () => {
      // A triangle of 6 px: every corner is within 8 px of the next.
      const reading = readPolygon(
        closed([
          { x: 100, y: 100 },
          { x: 106, y: 100 },
          { x: 103, y: 105 },
        ]),
      );
      expect(reading.corners).toHaveLength(2);
      expect(isStraightSided(reading)).toBe(false);
    });
  });

  describe('where a corner is put', () => {
    const lowest = (corners: readonly Vec[]): Vec =>
      corners.reduce((best, corner) => (corner.y < best.y ? corner : best));

    it('fits a side through three points, and leaves the corners of a shorter side as found', () => {
      // A box of 200 by 20 px with a corner cut off by 7 px. The outline is read at 128
      // places, 3.4 px apart: the cut, 9.9 px long, has two of them away from its ends, and
      // the 13 px left of the right side has three.
      const reading = readPolygon(cutBox(200, 20, 7));
      expect(placed(reading.corners)).toEqual([
        '100.0,100.0',
        '100.0,120.0',
        // The two ends of the cut are places on the outline, not where its sides meet.
        '290.7,100.0',
        '298.6,105.6',
        // The side below it is fitted, and meets the bottom side at the corner.
        '300.0,120.0',
      ]);
    });

    it('leaves a very sharp point where it was found', () => {
      // The sides of a point of under 12 degrees are too nearly parallel to say where they meet.
      const point = { x: 110, y: 180 };
      const reading = readPolygon(closed([{ x: 100, y: 300 }, { x: 120, y: 300 }, point]));
      expect(reading.corners).toHaveLength(3);
      const found = lowest(reading.corners);
      // A place on the outline, 0.19 px down one side from the point itself.
      expect(found.x).toBeCloseTo(109.98, 1);
      expect(found.y).toBeCloseTo(180.19, 1);
    });

    it('leaves a corner where it was found when its sides would meet far from it', () => {
      // A narrow point with one side bent inwards by 8 px: the straight line that follows
      // that side best meets the other side 15 px below the point.
      const point = { x: 130, y: 130 };
      const reading = readPolygon(
        closed([{ x: 100, y: 300 }, { x: 160, y: 300 }, point, { x: 123, y: 215 }]),
      );
      expect(reading.corners).toHaveLength(3);
      const found = lowest(reading.corners);
      expect(Math.hypot(found.x - point.x, found.y - point.y)).toBeLessThan(2);
    });

    it('does not judge how a side bows from fewer than two points in its middle or at its ends', () => {
      // Boxes with a corner cut off by 6 px: the cut has one or two places of the outline on
      // it. Nothing here bows.
      for (const width of [200, 400]) {
        const reading = readPolygon(cutBox(width, 16, 6));
        expect(reading.corners, String(width)).toHaveLength(4);
        expect(reading.sideRoundness, String(width)).toBeLessThan(0.001);
        expect(Math.abs(reading.roundness), String(width)).toBeLessThan(0.001);
      }
    });
  });

  describe('outlines with no polygon in them', () => {
    it.each([
      ['no points', []],
      ['one point', [{ x: 10, y: 10 }]],
      [
        'two points',
        [
          { x: 10, y: 10 },
          { x: 90, y: 10 },
        ],
      ],
    ])('reads nothing from %s', (_name, outline) => {
      const reading = readPolygon(outline);
      expect(reading.corners).toEqual([]);
      expect(isStraightSided(reading)).toBe(false);
    });

    it('reads a triangle from three points', () => {
      const corners = [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
        { x: 150, y: 180 },
      ];
      const reading = readPolygon(corners);
      expect(placed(reading.corners)).toEqual(placed(corners));
      expectExact(reading);
    });

    it('reads nothing from a line drawn there and back', () => {
      const reading = readPolygon(
        along([
          { x: 100, y: 100 },
          { x: 300, y: 100 },
          { x: 100, y: 100 },
        ]),
      );
      expect(reading.corners.length).toBeLessThan(3);
      expect(reading).toMatchObject({
        roundness: Infinity,
        sideRoundness: Infinity,
        nextSideRoundness: Infinity,
        residual: Infinity,
        sideRatio: 0,
        sameTurn: false,
        smallestTurn: 0,
      });
      expect(isStraightSided(reading)).toBe(false);
    });
  });

  it('remembers the reading of an outline', () => {
    const outline = closed(square);
    expect(readPolygon(outline)).toBe(readPolygon(outline));
    expect(readPolygon(closed(square))).not.toBe(readPolygon(outline));
    expect(readPolygon(closed(square))).toEqual(readPolygon(outline));
  });
});

describe('isStraightSided', () => {
  const straight: PolygonReading = {
    corners: square,
    roundness: 0,
    sideRoundness: 0,
    nextSideRoundness: 0,
    residual: 0,
    sideRatio: 1,
    sameTurn: true,
    smallestTurn: 90,
  };

  it('accepts a reading at every limit', () => {
    expect(isStraightSided(straight)).toBe(true);
    expect(
      isStraightSided({
        ...straight,
        roundness: STRAIGHT_MAX_ROUNDNESS,
        sideRoundness: STRAIGHT_MAX_SIDE_ROUNDNESS,
        nextSideRoundness: STRAIGHT_MAX_NEXT_SIDE_ROUNDNESS,
        residual: STRAIGHT_MAX_RESIDUAL,
        sideRatio: STRAIGHT_MIN_SIDE_RATIO,
      }),
    ).toBe(true);
  });

  it.each<[string, Partial<PolygonReading>]>([
    ['its sides bow a little too much on average', { roundness: STRAIGHT_MAX_ROUNDNESS + 0.001 }],
    ['one side bows a little too much', { sideRoundness: STRAIGHT_MAX_SIDE_ROUNDNESS + 0.001 }],
    [
      'a second side bows a little too much',
      { sideRoundness: 0.05, nextSideRoundness: STRAIGHT_MAX_NEXT_SIDE_ROUNDNESS + 0.001 },
    ],
    ['the polygon is a little too far off', { residual: STRAIGHT_MAX_RESIDUAL + 0.001 }],
    ['one side is a little too short', { sideRatio: STRAIGHT_MIN_SIDE_RATIO - 0.001 }],
  ])('refuses a reading when %s', (_name, change) => {
    expect(isStraightSided({ ...straight, ...change })).toBe(false);
  });

  it('does not mind sides that bow inwards, or corners that turn both ways', () => {
    expect(isStraightSided({ ...straight, roundness: -0.2, sameTurn: false })).toBe(true);
  });

  it('holds these limits', () => {
    expect(STRAIGHT_MAX_ROUNDNESS).toBe(0.014);
    expect(STRAIGHT_MAX_SIDE_ROUNDNESS).toBe(0.06);
    expect(STRAIGHT_MAX_NEXT_SIDE_ROUNDNESS).toBe(0.03);
    expect(STRAIGHT_MAX_RESIDUAL).toBe(0.04);
    expect(STRAIGHT_MIN_SIDE_RATIO).toBe(0.35);
  });
});
