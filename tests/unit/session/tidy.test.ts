import { describe, expect, it } from 'vitest';
import type { Vec } from '../../../src/core/geometry';
import type { Connection, DiagramNode, NodeShape } from '../../../src/core/model';
import { hexagonInset, insideShape, tidyPath } from '../../../src/core/session';
import { box, connection, node, sampleDocument } from '../../support/builders';

function at(x: number, y: number): Vec {
  return { x, y };
}

/** A connection from node 1 to node 2 along the given path. */
function link(...path: Vec[]): Connection {
  return connection(1, 1, 2, 'directed', [3], path);
}

function expectPoint(actual: Vec | undefined, x: number, y: number): void {
  expect(actual).toBeDefined();
  expect(actual!.x).toBeCloseTo(x, 2);
  expect(actual!.y).toBeCloseTo(y, 2);
}

describe('insideShape', () => {
  // A box that is not at the origin and not square: its center is (200, 150).
  const bounds = box(100, 100, 200, 100);
  const shapes: readonly NodeShape[] = ['rectangle', 'rounded', 'diamond', 'circle', 'hexagon'];

  it.each(shapes)('has the center of the box inside a %s', (shape) => {
    expect(insideShape(shape, bounds, at(200, 150))).toBe(true);
  });

  it.each(shapes)('has the middle of each side of the box on the edge of a %s', (shape) => {
    expect(insideShape(shape, bounds, at(100, 150))).toBe(true);
    expect(insideShape(shape, bounds, at(300, 150))).toBe(true);
    expect(insideShape(shape, bounds, at(200, 100))).toBe(true);
    expect(insideShape(shape, bounds, at(200, 200))).toBe(true);
  });

  it.each(shapes)('has a point just beyond the middle of each side outside a %s', (shape) => {
    expect(insideShape(shape, bounds, at(99.9, 150))).toBe(false);
    expect(insideShape(shape, bounds, at(300.1, 150))).toBe(false);
    expect(insideShape(shape, bounds, at(200, 99.9))).toBe(false);
    expect(insideShape(shape, bounds, at(200, 200.1))).toBe(false);
  });

  it.each(shapes)('has a point far from the box outside a %s', (shape) => {
    expect(insideShape(shape, bounds, at(0, 0))).toBe(false);
    expect(insideShape(shape, bounds, at(200, 400))).toBe(false);
    expect(insideShape(shape, bounds, at(500, 150))).toBe(false);
  });

  it.each(['rectangle', 'rounded'] as const)('has every corner of the box inside a %s', (shape) => {
    expect(insideShape(shape, bounds, at(100, 100))).toBe(true);
    expect(insideShape(shape, bounds, at(300, 100))).toBe(true);
    expect(insideShape(shape, bounds, at(300, 200))).toBe(true);
    expect(insideShape(shape, bounds, at(100, 200))).toBe(true);
  });

  it.each(['diamond', 'circle', 'hexagon'] as const)(
    'has every corner of the box outside a %s',
    (shape) => {
      expect(insideShape(shape, bounds, at(100, 100))).toBe(false);
      expect(insideShape(shape, bounds, at(300, 100))).toBe(false);
      expect(insideShape(shape, bounds, at(300, 200))).toBe(false);
      expect(insideShape(shape, bounds, at(100, 200))).toBe(false);
    },
  );

  it.each(['rectangle', 'rounded'] as const)(
    'has a point beyond one side only outside a %s',
    (shape) => {
      expect(insideShape(shape, bounds, at(301, 110))).toBe(false);
      expect(insideShape(shape, bounds, at(99, 190))).toBe(false);
      expect(insideShape(shape, bounds, at(110, 201))).toBe(false);
      expect(insideShape(shape, bounds, at(290, 99))).toBe(false);
    },
  );

  it('has the flat sides and the corners of a hexagon on its edge', () => {
    // The box is 200 x 100, so the slanted sides reach 25 into it.
    expect(hexagonInset(bounds)).toBe(25);
    for (const [x, y] of [
      [125, 100],
      [275, 100],
      [300, 150],
      [275, 200],
      [125, 200],
      [100, 150],
      [200, 100],
      [200, 200],
    ] as const) {
      expect(insideShape('hexagon', bounds, at(x, y)), `${x},${y}`).toBe(true);
    }
  });

  it('has the middle of each slanted side on the edge of a hexagon, and the point beyond it outside', () => {
    // The side from (275, 100) to (300, 150) has its middle at (287.5, 125).
    expect(insideShape('hexagon', bounds, at(287.5, 125))).toBe(true);
    expect(insideShape('hexagon', bounds, at(112.5, 125))).toBe(true);
    expect(insideShape('hexagon', bounds, at(287.5, 175))).toBe(true);
    expect(insideShape('hexagon', bounds, at(112.5, 175))).toBe(true);
    expect(insideShape('hexagon', bounds, at(288.5, 125))).toBe(false);
    expect(insideShape('hexagon', bounds, at(111.5, 125))).toBe(false);
    expect(insideShape('hexagon', bounds, at(287.5, 176))).toBe(false);
    expect(insideShape('hexagon', bounds, at(112.5, 174.5))).toBe(true);
    expect(insideShape('hexagon', bounds, at(112.5, 176))).toBe(false);
  });

  it('has the flat side of a hexagon end at its corners', () => {
    expect(insideShape('hexagon', bounds, at(276, 100))).toBe(false);
    expect(insideShape('hexagon', bounds, at(124, 200))).toBe(false);
    expect(insideShape('hexagon', bounds, at(274, 100))).toBe(true);
  });

  it('tells the hexagon apart from the diamond and from the box', () => {
    expect(insideShape('hexagon', bounds, at(270, 110))).toBe(true);
    expect(insideShape('diamond', bounds, at(270, 110))).toBe(false);
    expect(insideShape('hexagon', bounds, at(295, 110))).toBe(false);
    expect(insideShape('rectangle', bounds, at(295, 110))).toBe(true);
  });

  it('has the middle of each slanted side on the edge of a diamond', () => {
    expect(insideShape('diamond', bounds, at(150, 125))).toBe(true);
    expect(insideShape('diamond', bounds, at(250, 125))).toBe(true);
    expect(insideShape('diamond', bounds, at(250, 175))).toBe(true);
    expect(insideShape('diamond', bounds, at(150, 175))).toBe(true);
  });

  it('has a point just beyond a slanted side outside a diamond', () => {
    expect(insideShape('diamond', bounds, at(149, 125))).toBe(false);
    expect(insideShape('diamond', bounds, at(251, 125))).toBe(false);
    expect(insideShape('diamond', bounds, at(250, 176))).toBe(false);
    expect(insideShape('diamond', bounds, at(150, 176))).toBe(false);
  });

  it('follows the ellipse that fills the box for a circle', () => {
    // Three fifths across and four fifths down from the center is on the ellipse.
    expect(insideShape('circle', bounds, at(259, 189))).toBe(true);
    expect(insideShape('circle', bounds, at(141, 111))).toBe(true);
    expect(insideShape('circle', bounds, at(261, 191))).toBe(false);
    expect(insideShape('circle', bounds, at(139, 109))).toBe(false);
  });

  it('tells the shapes apart between the diamond and the circle', () => {
    const point = at(260, 185);
    expect(insideShape('diamond', bounds, point)).toBe(false);
    expect(insideShape('circle', bounds, point)).toBe(true);
    expect(insideShape('rectangle', bounds, point)).toBe(true);
    expect(insideShape('rounded', bounds, point)).toBe(true);
  });

  it('tells the shapes apart between the circle and the box', () => {
    const point = at(110, 195);
    expect(insideShape('diamond', bounds, point)).toBe(false);
    expect(insideShape('circle', bounds, point)).toBe(false);
    expect(insideShape('rectangle', bounds, point)).toBe(true);
    expect(insideShape('rounded', bounds, point)).toBe(true);
  });
});

describe('tidyPath', () => {
  const left = node(1, 'rectangle', box(0, 0, 100, 50), [1]);
  const right = node(2, 'rectangle', box(200, 0, 100, 50), [2]);
  const rectangles = { nodes: [left, right] };

  describe('between two rectangles', () => {
    it('cuts both ends of a center-to-center line at the edges of the nodes', () => {
      const path = tidyPath(link(at(50, 25), at(250, 25)), rectangles);
      expect(path).toHaveLength(2);
      expectPoint(path[0], 100, 25);
      expectPoint(path[1], 200, 25);
    });

    it('puts each cut end just outside its node, never inside', () => {
      const path = tidyPath(link(at(50, 25), at(250, 25)), rectangles);
      expect(path[0]!.x).toBeGreaterThan(100);
      expect(path[0]!.x).toBeLessThan(100.01);
      expect(path[1]!.x).toBeLessThan(200);
      expect(path[1]!.x).toBeGreaterThan(199.99);
      expect(insideShape('rectangle', left.bounds, path[0]!)).toBe(false);
      expect(insideShape('rectangle', right.bounds, path[1]!)).toBe(false);
    });

    it('cuts a slanted line where it crosses the edge', () => {
      const lower = node(2, 'rectangle', box(200, 200, 100, 50), [2]);
      const path = tidyPath(link(at(50, 25), at(250, 225)), { nodes: [left, lower] });
      expect(path).toHaveLength(2);
      // The line leaves the first node through its bottom edge and enters the second
      // through its top edge.
      expectPoint(path[0], 75, 50);
      expectPoint(path[1], 225, 200);
    });

    it('cuts at the segment that crosses the edge when several points lie inside a node', () => {
      const path = tidyPath(
        link(
          at(50, 25),
          at(60, 25),
          at(90, 25),
          at(150, 25),
          at(210, 25),
          at(240, 25),
          at(250, 25),
        ),
        rectangles,
      );
      expect(path).toHaveLength(3);
      expectPoint(path[0], 100, 25);
      expect(path[1]).toEqual(at(150, 25));
      expectPoint(path[2], 200, 25);
    });

    it('keeps the corners between the nodes, in order', () => {
      const lower = node(2, 'rectangle', box(200, 75, 100, 50), [2]);
      const path = tidyPath(link(at(50, 25), at(150, 25), at(150, 100), at(250, 100)), {
        nodes: [left, lower],
      });
      expect(path).toHaveLength(4);
      expectPoint(path[0], 100, 25);
      expect(path[1]).toEqual(at(150, 25));
      expect(path[2]).toEqual(at(150, 100));
      expectPoint(path[3], 200, 100);
    });

    it('cuts the segment that leaves the node even when it is not the first', () => {
      const path = tidyPath(link(at(50, 25), at(50, 40), at(50, 150), at(250, 150)), {
        nodes: [left, node(2, 'rectangle', box(200, 125, 100, 50), [2])],
      });
      expect(path).toHaveLength(3);
      expectPoint(path[0], 50, 50);
      expect(path[1]).toEqual(at(50, 150));
      expectPoint(path[2], 200, 150);
    });
  });

  describe('lines that stop short', () => {
    it('leaves a line that stops short of both nodes exactly as it was drawn', () => {
      const drawn = [at(120, 25), at(150, 30), at(180, 25)];
      expect(tidyPath(link(...drawn), rectangles)).toEqual(drawn);
    });

    it('leaves the end that stops short alone and cuts the other', () => {
      const startsInside = tidyPath(link(at(50, 25), at(180, 25)), rectangles);
      expect(startsInside).toHaveLength(2);
      expectPoint(startsInside[0], 100, 25);
      expect(startsInside[1]).toEqual(at(180, 25));

      const endsInside = tidyPath(link(at(120, 25), at(250, 25)), rectangles);
      expect(endsInside).toHaveLength(2);
      expect(endsInside[0]).toEqual(at(120, 25));
      expectPoint(endsInside[1], 200, 25);
    });

    it('treats an end on the very edge of its node as inside it', () => {
      const path = tidyPath(link(at(100, 25), at(200, 25)), rectangles);
      expect(path).toHaveLength(2);
      expectPoint(path[0], 100, 25);
      expectPoint(path[1], 200, 25);
      expect(path[0]!.x).toBeGreaterThan(100);
      expect(path[1]!.x).toBeLessThan(200);
    });
  });

  describe('lines that never leave a node', () => {
    it('returns a path that lies wholly inside the from node unchanged', () => {
      const drawn = [at(10, 10), at(50, 25), at(90, 40)];
      expect(tidyPath(link(...drawn), rectangles)).toEqual(drawn);
    });

    it('returns a path that lies wholly inside the to node unchanged', () => {
      const drawn = [at(210, 10), at(250, 25), at(290, 40)];
      expect(tidyPath(link(...drawn), rectangles)).toEqual(drawn);
    });
  });

  describe('other shapes', () => {
    it('cuts at the rim of a circle', () => {
      const circle = node(1, 'circle', box(0, 0, 100, 100), [1]);
      const far = node(2, 'rectangle', box(400, 400, 50, 50), [2]);
      // From the center (50, 50) along the direction (3, 4): the rim is 50 away, at (80, 90).
      const path = tidyPath(link(at(50, 50), at(140, 170)), { nodes: [circle, far] });
      expect(path).toHaveLength(2);
      expectPoint(path[0], 80, 90);
      expect(path[1]).toEqual(at(140, 170));
    });

    it('cuts at the rim of a circle at the to end', () => {
      const from = node(1, 'rectangle', box(400, 400, 50, 50), [1]);
      const circle = node(2, 'circle', box(0, 0, 100, 100), [2]);
      const path = tidyPath(link(at(200, 50), at(50, 50)), { nodes: [from, circle] });
      expect(path).toHaveLength(2);
      expect(path[0]).toEqual(at(200, 50));
      expectPoint(path[1], 100, 50);
    });

    it('cuts at the slanted side of a hexagon', () => {
      // 200 x 100 at the origin: the right-hand sides run from (175, 0) by (200, 50) to (175, 100).
      const hexagon = node(1, 'hexagon', box(0, 0, 200, 100), [1]);
      const far = node(2, 'rectangle', box(600, 400, 50, 50), [2]);
      // From the center (100, 50) along the direction (9, 2): the side is met at (190, 70).
      const path = tidyPath(link(at(100, 50), at(280, 90)), { nodes: [hexagon, far] });
      expect(path).toHaveLength(2);
      expectPoint(path[0], 190, 70);
      expect(path[1]).toEqual(at(280, 90));
    });

    it('cuts at the flat side of a hexagon at the to end', () => {
      const from = node(1, 'rectangle', box(600, 400, 50, 50), [1]);
      const hexagon = node(2, 'hexagon', box(0, 0, 200, 100), [2]);
      const path = tidyPath(link(at(100, 300), at(100, 50)), { nodes: [from, hexagon] });
      expect(path).toHaveLength(2);
      expect(path[0]).toEqual(at(100, 300));
      expectPoint(path[1], 100, 100);
    });

    it('cuts at the slanted side of a diamond', () => {
      const diamond = node(1, 'diamond', box(0, 0, 100, 100), [1]);
      const far = node(2, 'rectangle', box(400, 400, 50, 50), [2]);
      // From the center (50, 50) along the direction (3, 1): the side is met at (87.5, 62.5).
      const path = tidyPath(link(at(50, 50), at(200, 100)), { nodes: [diamond, far] });
      expect(path).toHaveLength(2);
      expectPoint(path[0], 87.5, 62.5);
      expect(path[1]).toEqual(at(200, 100));
    });

    it('cuts at the slanted side of a diamond at the to end', () => {
      const from = node(1, 'rectangle', box(400, 400, 50, 50), [1]);
      const diamond = node(2, 'diamond', box(0, 0, 100, 100), [2]);
      const path = tidyPath(link(at(150, 150), at(50, 50)), { nodes: [from, diamond] });
      expect(path).toHaveLength(2);
      expect(path[0]).toEqual(at(150, 150));
      expectPoint(path[1], 75, 75);
    });

    it('uses the shape of each node at its own end', () => {
      const circle = node(1, 'circle', box(0, 0, 100, 100), [1]);
      const diamond = node(2, 'diamond', box(200, 0, 100, 100), [2]);
      const path = tidyPath(link(at(50, 50), at(50, 150), at(250, 150), at(250, 50)), {
        nodes: [circle, diamond],
      });
      expect(path).toHaveLength(4);
      expectPoint(path[0], 50, 100);
      expect(path[1]).toEqual(at(50, 150));
      expect(path[2]).toEqual(at(250, 150));
      expectPoint(path[3], 250, 100);
    });

    it('leaves a line alone that ends in a corner of the box of a circle, outside the circle', () => {
      const circle = node(2, 'circle', box(200, 0, 100, 100), [2]);
      const drawn = [at(120, 25), at(205, 5)];
      expect(tidyPath(link(...drawn), { nodes: [left, circle] })).toEqual(drawn);
    });

    it('treats a rounded node as its box', () => {
      const rounded = node(1, 'rounded', box(0, 0, 100, 50), [1]);
      const path = tidyPath(link(at(50, 25), at(180, 25)), { nodes: [rounded, right] });
      expectPoint(path[0], 100, 25);
      expect(path[1]).toEqual(at(180, 25));
    });
  });

  describe('missing nodes', () => {
    it('leaves the from end alone when the from node is not in the document', () => {
      const path = tidyPath(link(at(50, 25), at(250, 25)), { nodes: [right] });
      expect(path).toHaveLength(2);
      expect(path[0]).toEqual(at(50, 25));
      expectPoint(path[1], 200, 25);
    });

    it('leaves the to end alone when the to node is not in the document', () => {
      const path = tidyPath(link(at(50, 25), at(250, 25)), { nodes: [left] });
      expect(path).toHaveLength(2);
      expectPoint(path[0], 100, 25);
      expect(path[1]).toEqual(at(250, 25));
    });

    it('returns the path as it was drawn when neither node is in the document', () => {
      const drawn = [at(50, 25), at(150, 80), at(250, 25)];
      expect(tidyPath(link(...drawn), { nodes: [] })).toEqual(drawn);
    });

    it('looks nodes up by id, not by position', () => {
      const other = node(3, 'rectangle', box(0, 0, 400, 400), [4]);
      const path = tidyPath(link(at(50, 25), at(250, 25)), { nodes: [other, right, left] });
      expect(path).toHaveLength(2);
      expectPoint(path[0], 100, 25);
      expectPoint(path[1], 200, 25);
    });
  });

  describe('the result', () => {
    it('is a new array, and the path of the connection itself is not modified', () => {
      const drawn = Object.freeze([
        Object.freeze(at(50, 25)),
        Object.freeze(at(150, 80)),
        Object.freeze(at(250, 25)),
      ]);
      const frozen = connection(1, 1, 2, 'directed', [3], drawn);
      const path = tidyPath(frozen, rectangles);

      expect(path).not.toBe(drawn);
      expect(path).toHaveLength(3);
      expect(frozen.path).toEqual([at(50, 25), at(150, 80), at(250, 25)]);
    });

    it('does not modify the path when only the to node is in the document', () => {
      const drawn = [at(50, 25), at(150, 80), at(250, 25)];
      const joined = link(...drawn);
      const path = tidyPath(joined, { nodes: [right] });
      expect(path).not.toBe(joined.path);
      expect(joined.path).toEqual([at(50, 25), at(150, 80), at(250, 25)]);
    });

    it('is a new array even when nothing is cut', () => {
      const joined = link(at(120, 25), at(180, 25));
      const path = tidyPath(joined, rectangles);
      expect(path).toEqual(joined.path);
      expect(path).not.toBe(joined.path);
    });

    it('always has at least 2 points', () => {
      const nodes: DiagramNode[] = [
        node(1, 'circle', box(0, 0, 100, 100), [1]),
        node(2, 'diamond', box(60, 0, 100, 100), [2]),
      ];
      const paths: Vec[][] = [
        [at(50, 50), at(110, 50)],
        [at(50, 50), at(60, 50)],
        [at(110, 50), at(50, 50)],
        [at(50, 50), at(300, 300)],
        [at(300, 300), at(110, 50)],
        [at(300, 300), at(400, 400)],
        [at(50, 50), at(80, 50), at(110, 50)],
        [at(50, 50), at(50, 300), at(110, 300), at(110, 50)],
      ];
      for (const drawn of paths) {
        const path = tidyPath(link(...drawn), { nodes });
        expect(path.length).toBeGreaterThanOrEqual(2);
        expect(path.length).toBeLessThanOrEqual(drawn.length);
        expect(path.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
      }
    });

    it('tidies the connection of the sample document to the edges of its nodes', () => {
      const document = sampleDocument();
      const path = tidyPath(document.connections[0]!, document);
      // It runs from the bottom edge of n1, where it was drawn to, down to the top point of
      // the diamond n2. Both ends were drawn exactly on the edge, so they barely move.
      expect(path).toHaveLength(2);
      expectPoint(path[0], 50, 50);
      expectPoint(path[1], 50, 200);
    });
  });
});

describe('hexagonInset', () => {
  it('is a quarter of the height of a wide hexagon', () => {
    expect(hexagonInset(box(0, 0, 200, 100))).toBe(25);
    expect(hexagonInset(box(50, 50, 101, 100))).toBe(25);
  });

  it('is a quarter of the width of a tall hexagon, so the flat sides never vanish', () => {
    expect(hexagonInset(box(0, 0, 40, 100))).toBe(10);
    expect(hexagonInset(box(0, 0, 100, 100))).toBe(25);
    expect(hexagonInset(box(0, 0, 99, 100))).toBe(24.75);
  });
});
