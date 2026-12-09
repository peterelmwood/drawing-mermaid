import { describe, expect, it } from 'vitest';
import type { Vec } from '../../../src/core/geometry';
import {
  emptyDocument,
  type Connection,
  type DiagramDocument,
  type DiagramNode,
  type Stroke,
} from '../../../src/core/model';
import { CONNECTION_HIT_TOLERANCE_PX, hitTest } from '../../../src/core/session';
import { box, connection, node, pts, sampleDocument, stroke } from '../../support/builders';

function documentOf(
  nodes: readonly DiagramNode[],
  connections: readonly Connection[] = [],
  strokes: readonly Stroke[] = [],
): DiagramDocument {
  return { ...emptyDocument(), strokes, nodes, connections };
}

function at(x: number, y: number): Vec {
  return { x, y };
}

/** A straight connection between the given points; the nodes it names do not matter here. */
function line(number: number, ...path: Vec[]): Connection {
  return connection(number, 1, 2, 'directed', [number], path);
}

describe('CONNECTION_HIT_TOLERANCE_PX', () => {
  it('is 10 pixels', () => {
    expect(CONNECTION_HIT_TOLERANCE_PX).toBe(10);
  });
});

describe('hitTest', () => {
  describe('nodes', () => {
    const only = node(1, 'rectangle', box(100, 200, 80, 40), [1]);
    const document = documentOf([only]);

    it('hits a node at a point inside its box', () => {
      const hit = hitTest(document, at(140, 220));
      expect(hit).toEqual({ kind: 'node', element: only });
      expect(hit!.element).toBe(only);
    });

    it.each([
      ['left edge', 100, 220],
      ['right edge', 180, 220],
      ['top edge', 140, 200],
      ['bottom edge', 140, 240],
      ['top left corner', 100, 200],
      ['bottom right corner', 180, 240],
    ])('hits a node at a point on its %s', (_name, x, y) => {
      expect(hitTest(document, at(x, y))).toEqual({ kind: 'node', element: only });
    });

    it.each([
      ['left of', 99.9, 220],
      ['right of', 180.1, 220],
      ['above', 140, 199.9],
      ['below', 140, 240.1],
    ])('misses a node at a point just %s it', (_name, x, y) => {
      expect(hitTest(document, at(x, y))).toBeNull();
    });

    it('hits a node of any shape anywhere in its box', () => {
      const circle = node(1, 'circle', box(0, 0, 100, 100), [1]);
      const diamond = node(2, 'diamond', box(200, 0, 100, 100), [2]);
      const hexagon = node(3, 'hexagon', box(400, 0, 100, 100), [3]);
      const both = documentOf([circle, diamond, hexagon]);
      expect(hitTest(both, at(2, 2))).toEqual({ kind: 'node', element: circle });
      expect(hitTest(both, at(298, 98))).toEqual({ kind: 'node', element: diamond });
      expect(hitTest(both, at(402, 2))).toEqual({ kind: 'node', element: hexagon });
      expect(hitTest(both, at(498, 98))).toEqual({ kind: 'node', element: hexagon });
    });

    it('hits the most recently created of two overlapping nodes', () => {
      const older = node(1, 'rectangle', box(0, 0, 100, 100), [1]);
      const newer = node(2, 'rectangle', box(50, 50, 100, 100), [2]);
      const overlapping = documentOf([older, newer]);
      expect(hitTest(overlapping, at(75, 75))).toEqual({ kind: 'node', element: newer });
      expect(hitTest(overlapping, at(100, 100))).toEqual({ kind: 'node', element: newer });
    });

    it('hits the older of two overlapping nodes where only it is', () => {
      const older = node(1, 'rectangle', box(0, 0, 100, 100), [1]);
      const newer = node(2, 'rectangle', box(50, 50, 100, 100), [2]);
      const overlapping = documentOf([older, newer]);
      expect(hitTest(overlapping, at(25, 25))).toEqual({ kind: 'node', element: older });
      expect(hitTest(overlapping, at(125, 125))).toEqual({ kind: 'node', element: newer });
    });

    it('hits the most recently created of three nodes stacked on one another', () => {
      const nodes = [1, 2, 3].map((n) => node(n, 'rectangle', box(0, 0, 100, 100), [n]));
      expect(hitTest(documentOf(nodes), at(50, 50))).toEqual({ kind: 'node', element: nodes[2] });
    });

    it('finds the first node of several', () => {
      const nodes = [
        node(1, 'rectangle', box(0, 0, 50, 50), [1]),
        node(2, 'rounded', box(100, 0, 50, 50), [2]),
        node(3, 'circle', box(200, 0, 50, 50), [3]),
      ];
      const several = documentOf(nodes);
      expect(hitTest(several, at(25, 25))).toEqual({ kind: 'node', element: nodes[0] });
      expect(hitTest(several, at(125, 25))).toEqual({ kind: 'node', element: nodes[1] });
      expect(hitTest(several, at(225, 25))).toEqual({ kind: 'node', element: nodes[2] });
    });
  });

  describe('connections', () => {
    const horizontal = line(1, at(100, 300), at(300, 300));
    const document = documentOf([], [horizontal]);

    it('hits a connection at a point on its line', () => {
      const hit = hitTest(document, at(200, 300));
      expect(hit).toEqual({ kind: 'connection', element: horizontal });
      expect(hit!.element).toBe(horizontal);
    });

    it('hits a connection at a point within the tolerance of its line', () => {
      expect(hitTest(document, at(200, 305))).toEqual({ kind: 'connection', element: horizontal });
      expect(hitTest(document, at(200, 291))).toEqual({ kind: 'connection', element: horizontal });
    });

    it('hits a connection at a point exactly the tolerance from its line', () => {
      expect(hitTest(document, at(200, 310))).toEqual({ kind: 'connection', element: horizontal });
      expect(hitTest(document, at(200, 290))).toEqual({ kind: 'connection', element: horizontal });
    });

    it('misses a connection at a point just beyond the tolerance', () => {
      expect(hitTest(document, at(200, 310.01))).toBeNull();
      expect(hitTest(document, at(200, 289.99))).toBeNull();
    });

    it('measures from the end of the line for a point past it', () => {
      expect(hitTest(document, at(310, 300))).toEqual({ kind: 'connection', element: horizontal });
      expect(hitTest(document, at(306, 308))).toEqual({ kind: 'connection', element: horizontal });
      expect(hitTest(document, at(310.01, 300))).toBeNull();
      expect(hitTest(document, at(308, 308))).toBeNull();
    });

    it('hits a connection near any part of a bent line', () => {
      const bent = line(1, at(0, 0), at(100, 0), at(100, 100));
      const withBend = documentOf([], [bent]);
      expect(hitTest(withBend, at(50, 6))).toEqual({ kind: 'connection', element: bent });
      expect(hitTest(withBend, at(94, 50))).toEqual({ kind: 'connection', element: bent });
      expect(hitTest(withBend, at(50, 50))).toBeNull();
    });

    it('hits the nearer of two connections, whichever was created first', () => {
      const upper = line(1, at(0, 100), at(200, 100));
      const lower = line(2, at(0, 112), at(200, 112));
      const nearUpper = at(100, 104);
      const nearLower = at(100, 108);

      expect(hitTest(documentOf([], [upper, lower]), nearUpper)!.element).toBe(upper);
      expect(hitTest(documentOf([], [upper, lower]), nearLower)!.element).toBe(lower);

      const swapped = documentOf(
        [],
        [
          { ...lower, id: 'e1' },
          { ...upper, id: 'e2' },
        ],
      );
      expect(hitTest(swapped, nearUpper)!.element.id).toBe('e2');
      expect(hitTest(swapped, nearLower)!.element.id).toBe('e1');
    });

    it('hits the earlier connection when two are exactly as near', () => {
      const upper = line(1, at(0, 100), at(200, 100));
      const lower = line(2, at(0, 112), at(200, 112));
      const between = at(100, 106);
      expect(hitTest(documentOf([], [upper, lower]), between)).toEqual({
        kind: 'connection',
        element: upper,
      });

      const lowerFirst = { ...lower, id: 'e1' };
      const swapped = documentOf([], [lowerFirst, { ...upper, id: 'e2' }]);
      expect(hitTest(swapped, between)).toEqual({ kind: 'connection', element: lowerFirst });
    });

    it('hits the earlier of two connections that lie on top of each other', () => {
      const first = line(1, at(0, 100), at(200, 100));
      const second = line(2, at(0, 100), at(200, 100));
      expect(hitTest(documentOf([], [first, second]), at(100, 100))!.element).toBe(first);
    });

    it('skips a connection out of reach in favour of a later one within reach', () => {
      const far = line(1, at(0, 0), at(200, 0));
      const near = line(2, at(0, 100), at(200, 100));
      expect(hitTest(documentOf([], [far, near]), at(100, 95))).toEqual({
        kind: 'connection',
        element: near,
      });
      expect(hitTest(documentOf([], [far, near]), at(100, 50))).toBeNull();
    });
  });

  describe('nodes and connections together', () => {
    it('hits the node, not a connection that passes through it', () => {
      const first = node(1, 'rectangle', box(0, 0, 100, 50), [1]);
      const second = node(2, 'rectangle', box(300, 0, 100, 50), [2]);
      const through = connection(1, 1, 2, 'directed', [3], [at(50, 25), at(350, 25)]);
      const document = documentOf([first, second], [through]);

      expect(hitTest(document, at(50, 25))).toEqual({ kind: 'node', element: first });
      expect(hitTest(document, at(350, 25))).toEqual({ kind: 'node', element: second });
      expect(hitTest(document, at(200, 25))).toEqual({ kind: 'connection', element: through });
    });

    it('hits the node even when the connection was created later and is nearer', () => {
      const big = node(1, 'rectangle', box(0, 0, 200, 200), [1]);
      const other = node(2, 'rectangle', box(400, 0, 50, 50), [2]);
      const across = connection(1, 1, 2, 'undirected', [3], [at(150, 100), at(400, 25)]);
      expect(hitTest(documentOf([big, other], [across]), at(150, 100))).toEqual({
        kind: 'node',
        element: big,
      });
    });

    it('finds each element of the sample document', () => {
      const document = sampleDocument();
      expect(hitTest(document, at(10, 10))).toEqual({ kind: 'node', element: document.nodes[0] });
      expect(hitTest(document, at(50, 240))).toEqual({ kind: 'node', element: document.nodes[1] });
      expect(hitTest(document, at(55, 120))).toEqual({
        kind: 'connection',
        element: document.connections[0],
      });
      expect(hitTest(document, at(61, 120))).toBeNull();
    });
  });

  describe('nothing to hit', () => {
    it('gives null for an empty document', () => {
      expect(hitTest(emptyDocument(), at(0, 0))).toBeNull();
      expect(hitTest(emptyDocument(), at(150, 150))).toBeNull();
    });

    it('gives null for empty canvas in a document with nodes and connections', () => {
      expect(hitTest(sampleDocument(), at(500, 500))).toBeNull();
      expect(hitTest(sampleDocument(), at(150, 120))).toBeNull();
    });

    it('never hits sketch strokes', () => {
      const ink = stroke(1, pts([100, 100], [200, 100], [200, 200]));
      const held = stroke(2, pts([100, 300], [200, 300]), true);
      const document = documentOf([], [], [ink, held]);
      expect(hitTest(document, at(100, 100))).toBeNull();
      expect(hitTest(document, at(150, 100))).toBeNull();
      expect(hitTest(document, at(200, 150))).toBeNull();
      expect(hitTest(document, at(150, 300))).toBeNull();
    });

    it('never hits the sketch stroke of the sample document', () => {
      // Stroke s5 runs from (0,0) by (10,0) to (10,10), inside node n1: the node is hit.
      const document = sampleDocument();
      const withoutElements = { ...document, nodes: [], connections: [] };
      expect(hitTest(withoutElements, at(10, 0))).toBeNull();
      expect(hitTest(document, at(10, 0))).toEqual({ kind: 'node', element: document.nodes[0] });
    });
  });
});
