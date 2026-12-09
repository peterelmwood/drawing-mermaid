import { describe, expect, it } from 'vitest';
import { pathLength, type Vec } from '../../../src/core/geometry';
import type { Point, Stroke } from '../../../src/core/model';
import { chainOutlines, joinParts, joinTolerance } from '../../../src/core/recognition/outlines';
import { fitShape } from '../../../src/core/recognition/shape-fit';
import {
  JOIN_TOLERANCE_PX,
  JOIN_TOLERANCE_RATIO,
  MAX_CHAIN_STEPS,
  MAX_OUTLINE_STROKES,
} from '../../../src/core/recognition/thresholds';
import { box, pts, stroke, timed } from '../../support/builders';
import { along } from '../../support/figures';
import { createRng, sketchDiamond, sketchRectangle } from '../../support/sketch';

type Corner = readonly [number, number];

const reversed = (points: readonly Point[]): Point[] => [...points].reverse();

/** Strokes numbered from 1 in the order given. */
const numbered = (...paths: readonly (readonly Point[])[]): Stroke[] =>
  paths.map((points, index) => stroke(index + 1, points));

// The four sides of a 100 px square, each drawn clockwise.
const TOP = pts([0, 0], [100, 0]);
const RIGHT = pts([100, 0], [100, 100]);
const BOTTOM = pts([100, 100], [0, 100]);
const LEFT = pts([0, 100], [0, 0]);

// The same square as two halves.
const UPPER = pts([0, 0], [100, 0], [100, 100]);
const LOWER = pts([100, 100], [0, 100], [0, 0]);

describe('joinTolerance', () => {
  it('is the pixel tolerance for short strokes', () => {
    expect(joinTolerance(0, 0)).toBe(JOIN_TOLERANCE_PX);
    expect(joinTolerance(40, 79)).toBe(12);
  });

  it('is a share of the longer stroke once that is more', () => {
    expect(joinTolerance(200, 10)).toBe(30);
    expect(joinTolerance(10, 200)).toBe(30);
    expect(joinTolerance(300, 400)).toBe(60);
    expect(joinTolerance(100, 100)).toBe(JOIN_TOLERANCE_RATIO * 100);
  });

  it('changes from one to the other where they are equal', () => {
    expect(joinTolerance(80, 80)).toBe(12);
    expect(joinTolerance(81, 80)).toBeCloseTo(12.15, 9);
  });
});

describe('chainOutlines', () => {
  describe('finding an outline', () => {
    it('joins two halves', () => {
      const [upper, lower] = numbered(UPPER, LOWER);
      expect(chainOutlines([upper!, lower!])).toEqual([
        { strokes: [upper, lower], points: [...UPPER, ...LOWER] },
      ]);
    });

    it('follows a half that was drawn the other way round backwards', () => {
      const [upper, lower] = numbered(UPPER, reversed(LOWER));
      expect(chainOutlines([upper!, lower!])).toEqual([
        { strokes: [upper, lower], points: [...UPPER, ...LOWER] },
      ]);
    });

    it('joins four sides drawn in turn', () => {
      const sides = numbered(TOP, RIGHT, BOTTOM, LEFT);
      expect(chainOutlines(sides)).toEqual([
        { strokes: sides, points: [...TOP, ...RIGHT, ...BOTTOM, ...LEFT] },
      ]);
    });

    it('lists strokes in drawing order while the points go once around', () => {
      // Top, then bottom (left to right), then left (downwards), then right (upwards).
      const sides = numbered(TOP, reversed(BOTTOM), reversed(LEFT), reversed(RIGHT));
      const outlines = chainOutlines(sides);
      expect(outlines).toHaveLength(1);
      expect(outlines[0]!.strokes).toEqual(sides);
      // Around: top, right, bottom, left, each followed clockwise whichever way it was drawn.
      expect(outlines[0]!.points).toEqual([...TOP, ...RIGHT, ...BOTTOM, ...LEFT]);
      expect(outlines[0]!.points.map((p) => [p.x, p.y])).toEqual([
        [0, 0],
        [100, 0],
        [100, 0],
        [100, 100],
        [100, 100],
        [0, 100],
        [0, 100],
        [0, 0],
      ]);
    });

    it('finds the square whatever the order and direction of its four sides', () => {
      const sides = [TOP, RIGHT, BOTTOM, LEFT];
      const orders: number[][] = [];
      const permute = (taken: number[]): void => {
        if (taken.length === 4) {
          orders.push(taken);
          return;
        }
        for (let side = 0; side < 4; side++) {
          if (!taken.includes(side)) {
            permute([...taken, side]);
          }
        }
      };
      permute([]);
      expect(orders).toHaveLength(24);

      for (const order of orders) {
        for (let flips = 0; flips < 16; flips++) {
          const strokes = numbered(
            ...order.map((side, i) => ((flips >> i) & 1 ? reversed(sides[side]!) : sides[side]!)),
          );
          const outlines = chainOutlines(strokes);
          expect(outlines).toHaveLength(1);
          const { strokes: used, points } = outlines[0]!;
          expect(used).toEqual(strokes);
          // It begins with the first stroke as drawn, each side ends where the next begins,
          // and the four corners are each visited once.
          expect(points.slice(0, 2)).toEqual(strokes[0]!.points);
          expect(points).toHaveLength(8);
          const corners = new Set<string>();
          for (let i = 0; i < 8; i += 2) {
            const sideStart = points[i]!;
            const sideEnd = points[i + 1]!;
            const next = points[(i + 2) % 8]!;
            expect([sideEnd.x, sideEnd.y]).toEqual([next.x, next.y]);
            corners.add(`${sideStart.x},${sideStart.y}`);
          }
          expect([...corners].sort()).toEqual(['0,0', '0,100', '100,0', '100,100']);
        }
      }
    });

    it('joins three strokes whose ends do not quite touch', () => {
      const strokes = numbered(
        pts([0, 0], [100, 0]),
        pts([100, 5], [50, 80]),
        pts([50, 85], [0, 5]),
      );
      expect(chainOutlines(strokes)).toEqual([
        { strokes, points: strokes.flatMap((s) => s.points) },
      ]);
    });

    it('joins the strokes of a simulated hand-drawn rectangle into one outline', () => {
      for (const count of [2, 3, 4]) {
        const raw = sketchRectangle(createRng(7), box(80, 80, 140, 80), { strokes: count });
        const strokes = numbered(...raw);
        const outlines = chainOutlines(strokes);
        expect(outlines).toHaveLength(1);
        expect(outlines[0]!.strokes).toEqual(strokes);
        expect(outlines[0]!.points).toEqual(raw.flat());
        expect(fitShape(outlines[0]!.points)).toMatchObject({
          ok: true,
          fit: { shape: 'rectangle' },
        });
      }
    });

    it('joins the strokes of a simulated diamond drawn out of order and backwards', () => {
      const [a, b, c, d] = sketchDiamond(createRng(11), box(80, 80, 130, 90), { strokes: 4 });
      const strokes = numbered(a!, reversed(c!), d!, reversed(b!));
      const outlines = chainOutlines(strokes);
      expect(outlines).toHaveLength(1);
      expect(outlines[0]!.strokes).toEqual(strokes);
      expect(outlines[0]!.points).toEqual([...a!, ...b!, ...c!, ...d!]);
      expect(fitShape(outlines[0]!.points)).toMatchObject({ ok: true, fit: { shape: 'diamond' } });
    });
  });

  describe('releasing strokes that do not close', () => {
    it('returns nothing for no strokes', () => {
      expect(chainOutlines([])).toEqual([]);
    });

    it('returns nothing for one stroke, even one whose ends meet', () => {
      expect(chainOutlines(numbered(UPPER))).toEqual([]);
      expect(chainOutlines(numbered([...UPPER, ...LOWER]))).toEqual([]);
    });

    it('returns nothing for three sides of a square', () => {
      expect(chainOutlines(numbered(TOP, RIGHT, BOTTOM))).toEqual([]);
      expect(chainOutlines(numbered(LEFT, BOTTOM, TOP))).toEqual([]);
    });

    it('returns nothing for strokes that are nowhere near each other', () => {
      expect(chainOutlines(numbered(TOP, pts([500, 500], [600, 500])))).toEqual([]);
    });
  });

  describe('how near two ends must be', () => {
    // A long first stroke whose ends are 100 px apart, and a shorter second stroke that
    // comes back from one end to the other. `startGap` and `endGap` move its two ends away.
    const hook = pts([0, 0], [0, -100], [100, -100], [100, 0]);
    const back = (startGap: number, endGap: number): Point[] =>
      pts([100, startGap], [100, 60], [0, 60], [0, endGap]);
    const reach = joinTolerance(pathLength(hook), pathLength(back(0, 0)));

    it('is 15% of the longer stroke here', () => {
      expect(pathLength(hook)).toBe(300);
      expect(reach).toBe(45);
    });

    it('joins a stroke that begins exactly that far from the last end', () => {
      const strokes = numbered(hook, back(reach, 0));
      expect(chainOutlines(strokes)).toEqual([
        { strokes, points: strokes.flatMap((s) => s.points) },
      ]);
    });

    it('does not join a stroke that begins a little farther away', () => {
      expect(chainOutlines(numbered(hook, back(reach + 0.5, 0)))).toEqual([]);
    });

    it('closes when the last stroke ends exactly that far from where the first began', () => {
      const strokes = numbered(hook, back(0, reach));
      expect(chainOutlines(strokes)).toEqual([
        { strokes, points: strokes.flatMap((s) => s.points) },
      ]);
    });

    it('does not close when the last stroke ends a little farther away', () => {
      expect(chainOutlines(numbered(hook, back(0, reach + 0.5)))).toEqual([]);
    });

    describe('for short strokes', () => {
      const smallHook = pts([0, 0], [0, -20], [30, -20], [30, 0]);
      const smallBack = (startGap: number, endGap: number): Point[] =>
        pts([30, startGap], [30, 20], [0, 20], [0, endGap]);

      it('is the pixel tolerance', () => {
        expect(joinTolerance(pathLength(smallHook), pathLength(smallBack(0, 0)))).toBe(
          JOIN_TOLERANCE_PX,
        );
      });

      it('joins at exactly the pixel tolerance and not beyond', () => {
        const joined = numbered(smallHook, smallBack(JOIN_TOLERANCE_PX, 0));
        expect(chainOutlines(joined)).toEqual([
          { strokes: joined, points: joined.flatMap((s) => s.points) },
        ]);
        expect(chainOutlines(numbered(smallHook, smallBack(JOIN_TOLERANCE_PX + 0.5, 0)))).toEqual(
          [],
        );
      });

      it('closes at exactly the pixel tolerance and not beyond', () => {
        const closed = numbered(smallHook, smallBack(0, JOIN_TOLERANCE_PX));
        expect(chainOutlines(closed)).toEqual([
          { strokes: closed, points: closed.flatMap((s) => s.points) },
        ]);
        expect(chainOutlines(numbered(smallHook, smallBack(0, JOIN_TOLERANCE_PX + 0.5)))).toEqual(
          [],
        );
      });
    });
  });

  describe('choosing between strokes', () => {
    it('leaves unrelated strokes alone', () => {
      const [upper, stray, lower, far] = numbered(
        UPPER,
        pts([400, 400], [500, 450]),
        LOWER,
        pts([150, 150], [300, 300]),
      );
      expect(chainOutlines([upper!, stray!, lower!, far!])).toEqual([
        { strokes: [upper, lower], points: [...UPPER, ...LOWER] },
      ]);
    });

    it('finds two separate outlines whose strokes were drawn alternately', () => {
      const shift = (points: readonly Point[]): Point[] =>
        points.map((p) => ({ x: p.x + 300, y: p.y + 40, t: p.t }));
      const [a1, b1, a2, b2] = numbered(UPPER, shift(TOP), LOWER, [
        ...shift(RIGHT),
        ...shift(BOTTOM),
        ...shift(LEFT),
      ]);
      expect(chainOutlines([a1!, b1!, a2!, b2!])).toEqual([
        { strokes: [a1, a2], points: [...a1!.points, ...a2!.points] },
        { strokes: [b1, b2], points: [...b1!.points, ...b2!.points] },
      ]);
    });

    it('follows the nearest end first', () => {
      const [upper, farther, nearer] = numbered(
        UPPER,
        pts([100, 108], [0, 108], [0, 5]),
        pts([100, 102], [0, 102], [0, 2]),
      );
      expect(chainOutlines([upper!, farther!, nearer!])).toEqual([
        { strokes: [upper, nearer], points: [...upper!.points, ...nearer!.points] },
      ]);
    });

    it('follows the earlier of two strokes that are equally near', () => {
      const [upper, first, second] = numbered(UPPER, LOWER, pts([100, 100], [50, 150], [0, 0]));
      expect(chainOutlines([upper!, first!, second!])).toEqual([
        { strokes: [upper, first], points: [...UPPER, ...LOWER] },
      ]);
      const [upperAgain, secondFirst, firstSecond] = numbered(
        UPPER,
        pts([100, 100], [50, 150], [0, 0]),
        LOWER,
      );
      expect(chainOutlines([upperAgain!, secondFirst!, firstSecond!])).toEqual([
        { strokes: [upperAgain, secondFirst], points: [...UPPER, ...secondFirst!.points] },
      ]);
    });

    it('goes back and tries the next nearest when the nearest leads nowhere', () => {
      const [upper, deadEnd, lower] = numbered(
        UPPER,
        pts([100, 100], [160, 160]),
        pts([100, 105], [0, 105], [0, 3]),
      );
      expect(chainOutlines([upper!, deadEnd!, lower!])).toEqual([
        { strokes: [upper, lower], points: [...upper!.points, ...lower!.points] },
      ]);
    });

    it('does not use a stroke of one outline again for another', () => {
      // The second stroke is the first one again, 8 px off. Only one of them can have the
      // closing stroke.
      const [upper, copy, lower] = numbered(UPPER, pts([0, -8], [108, -8], [108, 100]), LOWER);
      expect(chainOutlines([upper!, copy!, lower!])).toEqual([
        { strokes: [upper, lower], points: [...UPPER, ...LOWER] },
      ]);
    });

    it('does not begin another outline with a stroke that is already part of one', () => {
      // The third stroke is the first one again, 8 px off, and would close with the second.
      const [upper, lower, copy] = numbered(UPPER, LOWER, pts([0, -8], [108, -8], [108, 100]));
      expect(chainOutlines([upper!, lower!, copy!])).toEqual([
        { strokes: [upper, lower], points: [...UPPER, ...LOWER] },
      ]);
    });
  });

  describe('limits', () => {
    /** The sides of a regular polygon, one stroke each, drawn in turn. */
    const polygon = (sides: number): Stroke[] => {
      const corners: Corner[] = [];
      for (let i = 0; i < sides; i++) {
        const angle = (2 * Math.PI * i) / sides;
        corners.push([300 + 100 * Math.cos(angle), 300 + 100 * Math.sin(angle)]);
      }
      return numbered(...corners.map((corner, i) => pts(corner, corners[(i + 1) % sides]!)));
    };

    it('joins as many strokes as an outline may have', () => {
      const strokes = polygon(MAX_OUTLINE_STROKES);
      expect(strokes).toHaveLength(8);
      expect(chainOutlines(strokes)).toEqual([
        { strokes, points: strokes.flatMap((s) => s.points) },
      ]);
    });

    it('does not join one stroke more than that', () => {
      expect(chainOutlines(polygon(MAX_OUTLINE_STROKES + 1))).toEqual([]);
    });

    describe('the number of joins tried', () => {
      // A very long first stroke, so that anything within 600 px of its end may join it. Its
      // ends are 1400 px apart. The stroke that closes the outline is drawn last and begins
      // 510 px from the end. Before it come short dead-end strokes nearer to that end, far
      // from each other and from everything else; each is tried forwards and backwards.
      const long = pts([0, 0], [0, -1300], [1400, -1300], [1400, 0]);
      const closing = pts([900, 100], [500, 100]);
      const deadEnds = (count: number): Point[][] => {
        const strokes: Point[][] = [];
        for (let i = 0; i < count; i++) {
          const x = 1420 + 40 * (i % 8);
          const y = -60 + 40 * Math.floor(i / 8);
          strokes.push(pts([x, y], [x + 20, y]));
        }
        return strokes;
      };
      // Only one end of this one is near enough to be tried.
      const oneWay = pts([1800, 200], [2100, 200]);

      it('is set up as described', () => {
        expect(MAX_CHAIN_STEPS).toBe(64);
        expect(pathLength(long)).toBe(4000);
        expect(joinTolerance(pathLength(long), pathLength(closing))).toBe(600);
      });

      it('finds the outline when the closing stroke is the last join it may try', () => {
        const strokes = numbered(long, ...deadEnds(31), oneWay, closing);
        expect(chainOutlines(strokes)).toEqual([
          { strokes: [strokes[0], strokes[33]], points: [...long, ...closing] },
        ]);
      });

      it('gives up when the closing stroke would be one join too many', () => {
        expect(chainOutlines(numbered(long, ...deadEnds(32), closing))).toEqual([]);
      });

      it('finds the outline again with one dead end fewer', () => {
        const strokes = numbered(long, ...deadEnds(31), closing);
        expect(chainOutlines(strokes)).toEqual([
          { strokes: [strokes[0], strokes[32]], points: [...long, ...closing] },
        ]);
      });
    });
  });

  it('gives the same outlines every time', () => {
    const raw = [
      ...sketchRectangle(createRng(3), box(80, 80, 140, 80), { strokes: 4 }),
      ...sketchDiamond(createRng(4), box(300, 80, 130, 90), { strokes: 2 }),
      timed([
        { x: 500, y: 500 },
        { x: 560, y: 520 },
      ]),
    ];
    const strokes = numbered(...raw);
    const first = chainOutlines(strokes);
    expect(first).toHaveLength(2);
    expect(first.map((outline) => outline.strokes.map((s) => s.id))).toEqual([
      ['s1', 's2', 's3', 's4'],
      ['s5', 's6'],
    ]);
    expect(chainOutlines(strokes)).toEqual(first);
    expect(chainOutlines(structuredClone(strokes))).toEqual(first);
  });
});

// specs/002-recognition-gaps, User Story 3 (research R13): a chain that closes without being
// a shape must not keep its strokes from the outline that one of them belongs to.
describe('chainOutlines with a test for shapes', () => {
  const isShape = (points: readonly Vec[]): boolean => fitShape(points).ok;
  const side = (...corners: Corner[]): Point[] => timed(along(corners.map(([x, y]) => ({ x, y }))));

  // The sides of a 100 px square, with enough points for the fit, and the top side again.
  const top = side([0, 0], [100, 0]);
  const topAgain = side([2, 3], [98, 2]);
  const right = side([100, 0], [100, 100]);
  const bottom = side([100, 100], [0, 100]);
  const left = side([0, 100], [0, 0]);

  it('is given the points of a chain that returns to where it began', () => {
    const [upper, lower] = numbered(UPPER, LOWER);
    const asked: (readonly Vec[])[] = [];
    const outlines = chainOutlines([upper!, lower!], (points) => {
      asked.push(points);
      return true;
    });
    expect(asked).toEqual([[...UPPER, ...LOWER]]);
    expect(outlines).toEqual([{ strokes: [upper, lower], points: [...UPPER, ...LOWER] }]);
    expect(outlines[0]!.points).toBe(asked[0]);
  });

  it('is not asked about strokes that never return', () => {
    let asked = 0;
    const count = (): boolean => {
      asked++;
      return true;
    };
    expect(chainOutlines(numbered(TOP, RIGHT, BOTTOM), count)).toEqual([]);
    expect(chainOutlines(numbered(TOP), count)).toEqual([]);
    expect(asked).toBe(0);
  });

  it('keeps no chain that is refused, and leaves its strokes free', () => {
    const [upper, lower] = numbered(UPPER, LOWER);
    expect(chainOutlines([upper!, lower!], () => false)).toEqual([]);
  });

  it('gives nothing for two strokes drawn over each other', () => {
    const pair = numbered(top, topAgain);
    // They return to where they began: without the test this is an outline.
    expect(chainOutlines(pair)).toHaveLength(1);
    expect(chainOutlines(pair, isShape)).toEqual([]);
  });

  it('goes on with the next join when the nearest one closes a chain that is no shape', () => {
    // The lower half closes the outline and is tried first, being nearest. When that chain
    // is refused, the third stroke is tried: the upper half again, 8 px off, followed backwards.
    const [upper, lower, copy] = numbered(UPPER, LOWER, pts([0, -8], [108, -8], [100, 108]));
    const first = [...UPPER, ...LOWER];
    const refuseFirst = chainOutlines(
      [upper!, lower!, copy!],
      (points) => JSON.stringify(points) !== JSON.stringify(first),
    );
    expect(refuseFirst).toEqual([
      { strokes: [upper, copy], points: [...UPPER, ...reversed(copy!.points)] },
    ]);
  });

  it('finds the square when one side was drawn twice, whatever the drawing order', () => {
    const paths = [top, topAgain, right, bottom, left];
    const orders: number[][] = [];
    const arrange = (taken: number[]): void => {
      if (taken.length === paths.length) {
        orders.push(taken);
        return;
      }
      for (let index = 0; index < paths.length; index++) {
        if (!taken.includes(index)) {
          arrange([...taken, index]);
        }
      }
    };
    arrange([]);
    expect(orders).toHaveLength(120);

    for (const order of orders) {
      const strokes = numbered(...order.map((index) => paths[index]!));
      const outlines = chainOutlines(strokes, isShape);
      expect(outlines, order.join()).toHaveLength(1);
      const used = outlines[0]!.strokes.map((s) => paths.indexOf(s.points as Point[]));
      // The three other sides, and one of the two strokes of the top side.
      expect(used, order.join()).toHaveLength(4);
      expect(used, order.join()).toEqual(expect.arrayContaining([2, 3, 4]));
      // Listed in drawing order.
      expect(outlines[0]!.strokes.map((s) => s.id)).toEqual(
        [...outlines[0]!.strokes.map((s) => s.id)].sort(),
      );
      expect(fitShape(outlines[0]!.points)).toMatchObject({
        ok: true,
        fit: { shape: 'rectangle' },
      });
    }
  });

  it('finds the square when the two overlapping strokes were drawn in opposite directions', () => {
    const strokes = numbered(top, reversed(topAgain), right, bottom, left);
    const outlines = chainOutlines(strokes, isShape);
    expect(outlines).toHaveLength(1);
    expect(outlines[0]!.strokes).toHaveLength(4);
  });

  it('finds the outlines the search finds without the test, in the same order', () => {
    const raw = [
      ...sketchRectangle(createRng(3), box(80, 80, 140, 80), { strokes: 4 }),
      ...sketchDiamond(createRng(4), box(300, 80, 130, 90), { strokes: 2 }),
      timed([
        { x: 500, y: 500 },
        { x: 560, y: 520 },
      ]),
    ];
    const strokes = numbered(...raw);
    expect(chainOutlines(strokes, isShape)).toEqual(chainOutlines(strokes));
    expect(chainOutlines(strokes, isShape)).toHaveLength(2);
  });

  it('counts a chain that is refused among the joins it may try', () => {
    // A very long first stroke and 70 strokes that each close it. Every chain is refused,
    // and no more than the limit are tried from the first stroke.
    const long = pts([0, 0], [0, -1300], [1400, -1300], [1400, 0]);
    const closers: Point[][] = [];
    for (let i = 0; i < 70; i++) {
      closers.push(pts([900 + i, 100 + 3 * i], [500, 100 + 3 * i]));
    }
    let fromTheLongStroke = 0;
    const outlines = chainOutlines(numbered(long, ...closers), (points) => {
      if (points[0] === long[0]) {
        fromTheLongStroke++;
      }
      return false;
    });
    expect(outlines).toEqual([]);
    expect(fromTheLongStroke).toBe(MAX_CHAIN_STEPS);
  });

  describe('the points of a chain', () => {
    it('are the same array every time the same strokes are joined the same way', () => {
      const strokes = numbered(top, right, bottom, left);
      const first = chainOutlines(strokes, isShape)[0]!.points;
      expect(chainOutlines(strokes, isShape)[0]!.points).toBe(first);
      expect(chainOutlines(strokes)[0]!.points).toBe(first);
      // Also among other strokes, and for a chain that is refused each time.
      const more = numbered(top, pts([300, 300], [340, 300]), right, bottom, left);
      expect(chainOutlines(more, isShape)[0]!.points).toBe(first);
      const refused: (readonly Vec[])[] = [];
      const pair = numbered(top, topAgain);
      for (let pass = 0; pass < 2; pass++) {
        chainOutlines(pair, (points) => {
          refused.push(points);
          return false;
        });
      }
      expect(refused).toHaveLength(2);
      expect(refused[1]).toBe(refused[0]);
    });

    it('are another array for other strokes, or the same strokes joined another way', () => {
      const [a, b, c, d] = numbered(top, right, bottom, left);
      const first = chainOutlines([a!, b!, c!, d!])[0]!.points;
      // Equal strokes that are not the same strokes.
      const copies = numbered(side([0, 0], [100, 0]), right, bottom, left);
      const second = chainOutlines(copies)[0]!.points;
      expect(second).toEqual(first);
      expect(second).not.toBe(first);
      // The same first stroke, closed by one stroke in place of three.
      const closing = stroke(9, side([100, 0], [100, 100], [0, 100], [0, 0]));
      const third = chainOutlines([a!, closing])[0]!.points;
      expect(third).not.toBe(first);
      expect(chainOutlines([a!, closing])[0]!.points).toBe(third);
      // The same two strokes with the second followed backwards.
      const backwards = stroke(9, reversed(closing.points));
      const fourth = chainOutlines([a!, backwards])[0]!.points;
      expect(fourth).toEqual(third);
      expect(fourth).not.toBe(third);
      // A chain of the same length from the same first stroke, with another stroke in it.
      const rightAgain = stroke(8, side([100, 0], [100, 100]));
      const fifth = chainOutlines([a!, rightAgain, c!, d!])[0]!.points;
      expect(fifth).toEqual(first);
      expect(fifth).not.toBe(first);
      expect(chainOutlines([a!, b!, c!, d!])[0]!.points).toBe(first);
    });

    it('are remembered for as many chains from one stroke as one search can close', () => {
      const head = stroke(1, pts([0, 0], [100, 0], [100, 100]));
      const closer = (i: number): Stroke => stroke(2, pts([100, 100], [0, 100 + i], [0, 0]));
      const closers = Array.from({ length: MAX_CHAIN_STEPS + 1 }, (_, i) => closer(i));
      const firstTime = closers.map((other) => chainOutlines([head, other])[0]!.points);
      // The newest are remembered, the first one of 65 is not.
      expect(chainOutlines([head, closers[MAX_CHAIN_STEPS]!])[0]!.points).toBe(
        firstTime[MAX_CHAIN_STEPS],
      );
      expect(chainOutlines([head, closers[1]!])[0]!.points).toBe(firstTime[1]);
      const again = chainOutlines([head, closers[0]!])[0]!.points;
      expect(again).toEqual(firstTime[0]);
      expect(again).not.toBe(firstTime[0]);
    });
  });
});

describe('joinParts', () => {
  const first = pts([0, 0], [50, 0], [100, 0]);
  const second = pts([100, 0], [100, 50], [100, 100]);
  const third = pts([100, 100], [50, 100], [0, 100]);
  const forwards = (points: readonly Vec[]) => ({ points, reversed: false });
  const backwards = (points: readonly Vec[]) => ({ points, reversed: true });

  it('joins the strokes end to end, each the way the chain follows it', () => {
    expect(joinParts([forwards(first), backwards([...second].reverse())])).toEqual([
      ...first,
      ...second,
    ]);
  });

  it('gives the same array for the same strokes followed the same way', () => {
    const joined = joinParts([forwards(first), forwards(second)]);
    expect(joinParts([forwards(first), forwards(second)])).toBe(joined);
    expect(joined).toEqual([...first, ...second]);
  });

  it('does not take a chain for one that follows a stroke the other way', () => {
    const joined = joinParts([forwards(first), forwards(second)]);
    const other = joinParts([forwards(first), backwards(second)]);
    expect(other).not.toBe(joined);
    expect(other).toEqual([...first, ...[...second].reverse()]);
  });

  it('does not take a chain for a shorter or a longer one that begins the same way', () => {
    const two = joinParts([forwards(first), forwards(second)]);
    const three = joinParts([forwards(first), forwards(second), forwards(third)]);
    expect(three).toEqual([...first, ...second, ...third]);
    expect(joinParts([forwards(first), forwards(second)])).toBe(two);
    expect(joinParts([forwards(first)])).toEqual(first);
    expect(joinParts([forwards(first), forwards(second), forwards(third)])).toBe(three);
  });

  it('tells strokes apart by their arrays, not by what is in them', () => {
    const joined = joinParts([forwards(first), forwards(second)]);
    const copy = joinParts([forwards(first), forwards([...second])]);
    expect(copy).not.toBe(joined);
    expect(copy).toEqual(joined);
  });
});
