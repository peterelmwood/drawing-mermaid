import { describe, expect, it } from 'vitest';
import { rotateAround, type Vec } from '../../../src/core/geometry';
import {
  attachMargin,
  attachTo,
  findConnections,
  joinsTwoNodes,
  type ExistingLine,
  type FoundConnection,
  type NodeBox,
} from '../../../src/core/recognition/connections';
import { ATTACH_MARGIN_PX, ATTACH_MARGIN_RATIO } from '../../../src/core/recognition/thresholds';
import type { Stroke } from '../../../src/core/model';
import { box, pts, stroke } from '../../support/builders';
import { createRng, sketchArrow, sketchLine } from '../../support/sketch';

const at = (x: number, y: number): Vec => ({ x, y });

// Three nodes: A and B side by side, C below B. Their smaller side is 60 px, so the margin
// around each is the 12 px minimum.
const A: NodeBox = { id: 'n1', bounds: box(0, 0, 100, 60) };
const B: NodeBox = { id: 'n2', bounds: box(300, 0, 100, 60) };
const C: NodeBox = { id: 'n3', bounds: box(300, 200, 100, 60) };
const NODES = [A, B, C];

// A level line from just right of A to just left of B, and the pieces of its arrowheads.
const LINE = pts([105, 30], [295, 30]);
const LINE_PATH = [at(105, 30), at(295, 30)];
const HEAD_AT_B = pts([283, 22], [295, 30], [283, 38]);
const HEAD_AT_A = pts([117, 22], [105, 30], [117, 38]);
const UPPER_BARB_AT_B = pts([295, 30], [283, 22]);
const LOWER_BARB_AT_B = pts([295, 30], [283, 38]);

/** The new connections among the strokes, when no connection exists yet. */
function newLinks(strokes: readonly Stroke[], nodes: readonly NodeBox[]): FoundConnection[] {
  const found = findConnections(strokes, nodes);
  expect(found.amendments).toEqual([]);
  return [...found.connections];
}

describe('attachMargin', () => {
  it('is the pixel margin for a small box', () => {
    expect(attachMargin(box(0, 0, 100, 60))).toBe(ATTACH_MARGIN_PX);
    expect(attachMargin(box(0, 0, 40, 500))).toBe(12);
    expect(attachMargin(box(0, 0, 80, 80))).toBe(12);
  });

  it('is a share of the smaller side for a large box', () => {
    expect(attachMargin(box(0, 0, 200, 300))).toBe(30);
    expect(attachMargin(box(0, 0, 300, 200))).toBe(30);
    expect(attachMargin(box(50, 50, 100, 400))).toBe(ATTACH_MARGIN_RATIO * 100);
  });
});

describe('attachTo', () => {
  const small: NodeBox = { id: 'n7', bounds: box(100, 100, 100, 50) };
  const large: NodeBox = { id: 'n8', bounds: box(100, 100, 200, 200) };

  it('gives nothing when there are no nodes', () => {
    expect(attachTo(at(10, 10), [])).toBeNull();
  });

  it('gives nothing for a point far from every node', () => {
    expect(attachTo(at(200, 130), NODES)).toBeNull();
    expect(attachTo(at(-500, -500), NODES)).toBeNull();
  });

  it('attaches a point inside a node or on its edge', () => {
    expect(attachTo(at(150, 125), [small])).toBe('n7');
    expect(attachTo(at(100, 100), [small])).toBe('n7');
    expect(attachTo(at(350, 230), NODES)).toBe('n3');
  });

  it('attaches a point exactly the margin outside each side', () => {
    expect(attachTo(at(88, 125), [small])).toBe('n7');
    expect(attachTo(at(212, 125), [small])).toBe('n7');
    expect(attachTo(at(150, 88), [small])).toBe('n7');
    expect(attachTo(at(150, 162), [small])).toBe('n7');
  });

  it('does not attach a point a little more than the margin outside each side', () => {
    expect(attachTo(at(87.5, 125), [small])).toBeNull();
    expect(attachTo(at(212.5, 125), [small])).toBeNull();
    expect(attachTo(at(150, 87.5), [small])).toBeNull();
    expect(attachTo(at(150, 162.5), [small])).toBeNull();
  });

  it('grows the box squarely, so a corner reaches a little farther', () => {
    expect(attachTo(at(88, 88), [small])).toBe('n7');
    expect(attachTo(at(87.5, 88), [small])).toBeNull();
  });

  it('gives a large node a margin of 15% of its smaller side', () => {
    expect(attachTo(at(70, 200), [large])).toBe('n8');
    expect(attachTo(at(69.5, 200), [large])).toBeNull();
    expect(attachTo(at(200, 330), [large])).toBe('n8');
    expect(attachTo(at(200, 330.5), [large])).toBeNull();
  });

  describe('between two nodes', () => {
    // 10 px apart. The right one is narrow, so its middle is much nearer to the gap.
    const left: NodeBox = { id: 'n1', bounds: box(0, 0, 100, 60) };
    const narrow: NodeBox = { id: 'n2', bounds: box(110, 0, 40, 60) };
    const twin: NodeBox = { id: 'n3', bounds: box(110, 0, 100, 60) };

    it('attaches to the node whose box is nearer, whatever the order', () => {
      expect(attachTo(at(104, 30), [left, narrow])).toBe('n1');
      expect(attachTo(at(104, 30), [narrow, left])).toBe('n1');
      expect(attachTo(at(106, 30), [left, narrow])).toBe('n2');
      expect(attachTo(at(106, 30), [narrow, left])).toBe('n2');
    });

    it('attaches to the node whose middle is nearer when the boxes are equally near', () => {
      expect(attachTo(at(105, 30), [left, narrow])).toBe('n2');
      expect(attachTo(at(105, 30), [narrow, left])).toBe('n2');
    });

    it('attaches to the earlier node when the middles are equally near too', () => {
      expect(attachTo(at(105, 30), [left, twin])).toBe('n1');
      expect(attachTo(at(105, 30), [twin, left])).toBe('n3');
    });

    it('tells overlapping nodes apart by their middles', () => {
      const first: NodeBox = { id: 'n1', bounds: box(0, 0, 100, 100) };
      const second: NodeBox = { id: 'n2', bounds: box(60, 0, 100, 100) };
      expect(attachTo(at(70, 50), [first, second])).toBe('n1');
      expect(attachTo(at(70, 50), [second, first])).toBe('n1');
      expect(attachTo(at(90, 50), [first, second])).toBe('n2');
      expect(attachTo(at(90, 50), [second, first])).toBe('n2');
    });

    it('does not let a node the point is outside of win by its middle', () => {
      // Inside the margin of both; touching the left one, 2 px from the narrow one.
      expect(attachTo(at(100, 30), [left, { id: 'n2', bounds: box(102, 0, 10, 60) }])).toBe('n1');
    });
  });
});

describe('joinsTwoNodes', () => {
  it('is true for a line from one node to another', () => {
    expect(joinsTwoNodes(stroke(1, LINE), NODES)).toBe(true);
    expect(joinsTwoNodes(stroke(1, pts([50, 30], [350, 30])), NODES)).toBe(true);
    expect(joinsTwoNodes(stroke(1, pts([350, 195], [350, 65])), NODES)).toBe(true);
  });

  it('is false when the start is on no node', () => {
    expect(joinsTwoNodes(stroke(1, pts([200, 30], [295, 30])), NODES)).toBe(false);
  });

  it('is false when the end is on no node', () => {
    expect(joinsTwoNodes(stroke(1, pts([105, 30], [200, 30])), NODES)).toBe(false);
  });

  it('is false when both ends are on the same node', () => {
    expect(joinsTwoNodes(stroke(1, pts([50, 55], [50, 120], [90, 120], [90, 55])), NODES)).toBe(
      false,
    );
  });

  it('is false when there are no nodes, or only one', () => {
    expect(joinsTwoNodes(stroke(1, LINE), [])).toBe(false);
    expect(joinsTwoNodes(stroke(1, LINE), [A])).toBe(false);
  });

  it('goes by the tip of an arrow, not by where its head ends', () => {
    // The tip is within reach of B; the barb ends 30 px short of it.
    const arrow = pts([105, 30], [290, 30], [270, 40]);
    expect(joinsTwoNodes(stroke(1, arrow), NODES)).toBe(true);
    // A stroke that really ends 30 px short does not join.
    expect(joinsTwoNodes(stroke(1, pts([105, 30], [270, 40])), NODES)).toBe(false);
    // The same for a head at the start, drawn first.
    const backwards = pts([130, 40], [110, 30], [295, 30]);
    expect(joinsTwoNodes(stroke(1, backwards), NODES)).toBe(true);
    expect(joinsTwoNodes(stroke(1, pts([130, 40], [295, 30])), NODES)).toBe(false);
  });
});

describe('findConnections', () => {
  describe('direction', () => {
    it('is undirected for a plain line', () => {
      const line = stroke(1, LINE);
      expect(newLinks([line], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'undirected', path: LINE_PATH, strokes: [line] },
      ]);
    });

    it('is directed towards a head at the end', () => {
      const arrow = stroke(1, [...LINE, ...pts([283, 22], [295, 30], [283, 38])]);
      expect(newLinks([arrow], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'directed', path: LINE_PATH, strokes: [arrow] },
      ]);
    });

    it('is directed towards a head at the start, with the ends and the path turned round', () => {
      const arrow = stroke(1, [...pts([117, 22], [105, 30], [117, 38]), ...LINE]);
      expect(newLinks([arrow], NODES)).toEqual([
        {
          from: 'n2',
          to: 'n1',
          direction: 'directed',
          path: [at(295, 30), at(105, 30)],
          strokes: [arrow],
        },
      ]);
    });

    it('is bidirectional for heads at both ends, in the direction drawn', () => {
      const arrow = stroke(
        1,
        pts([117, 22], [105, 30], [117, 38], [105, 30], [295, 30], [283, 22], [295, 30], [283, 38]),
      );
      expect(newLinks([arrow], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'bidirectional', path: LINE_PATH, strokes: [arrow] },
      ]);
    });

    it('keeps the corners of a bent line in the path', () => {
      const bent = stroke(1, pts([105, 30], [200, 30], [200, 230], [295, 230], [283, 222]));
      expect(newLinks([bent], NODES)).toEqual([
        {
          from: 'n1',
          to: 'n3',
          direction: 'directed',
          path: [at(105, 30), at(200, 30), at(200, 230), at(295, 230)],
          strokes: [bent],
        },
      ]);
      const backwards = stroke(1, pts([117, 38], [105, 30], [200, 30], [200, 230], [295, 230]));
      expect(newLinks([backwards], NODES)).toEqual([
        {
          from: 'n3',
          to: 'n1',
          direction: 'directed',
          path: [at(295, 230), at(200, 230), at(200, 30), at(105, 30)],
          strokes: [backwards],
        },
      ]);
    });
  });

  describe('arrowheads drawn as their own strokes', () => {
    it('makes a line directed with a V at its end', () => {
      const line = stroke(1, LINE);
      const head = stroke(2, HEAD_AT_B);
      expect(newLinks([line, head], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'directed', path: LINE_PATH, strokes: [line, head] },
      ]);
    });

    it('turns a line round with a V at its start', () => {
      const line = stroke(1, LINE);
      const head = stroke(2, HEAD_AT_A);
      expect(newLinks([line, head], NODES)).toEqual([
        {
          from: 'n2',
          to: 'n1',
          direction: 'directed',
          path: [at(295, 30), at(105, 30)],
          strokes: [line, head],
        },
      ]);
    });

    it('takes two separate barbs as one head', () => {
      const line = stroke(1, LINE);
      const upper = stroke(2, UPPER_BARB_AT_B);
      const lower = stroke(3, LOWER_BARB_AT_B);
      expect(newLinks([line, upper, lower], NODES)).toEqual([
        {
          from: 'n1',
          to: 'n2',
          direction: 'directed',
          path: LINE_PATH,
          strokes: [line, upper, lower],
        },
      ]);
    });

    it('is bidirectional with a V at each end', () => {
      const line = stroke(1, LINE);
      const atB = stroke(2, HEAD_AT_B);
      const atA = stroke(3, HEAD_AT_A);
      expect(newLinks([line, atB, atA], NODES)).toEqual([
        {
          from: 'n1',
          to: 'n2',
          direction: 'bidirectional',
          path: LINE_PATH,
          strokes: [line, atB, atA],
        },
      ]);
    });

    it('is bidirectional with one head in the line and the other on its own', () => {
      const arrow = stroke(1, [...LINE, ...pts([283, 22], [295, 30], [283, 38])]);
      const atA = stroke(2, HEAD_AT_A);
      expect(newLinks([arrow, atA], NODES)).toEqual([
        {
          from: 'n1',
          to: 'n2',
          direction: 'bidirectional',
          path: LINE_PATH,
          strokes: [arrow, atA],
        },
      ]);
      const backwards = stroke(1, [...pts([117, 22], [105, 30], [117, 38]), ...LINE]);
      const atB = stroke(2, HEAD_AT_B);
      expect(newLinks([backwards, atB], NODES)).toEqual([
        {
          from: 'n1',
          to: 'n2',
          direction: 'bidirectional',
          path: LINE_PATH,
          strokes: [backwards, atB],
        },
      ]);
    });

    it('lists the line first and then its heads in drawing order', () => {
      const upper = stroke(1, UPPER_BARB_AT_B);
      const line = stroke(2, LINE);
      const lower = stroke(3, LOWER_BARB_AT_B);
      const atA = stroke(4, HEAD_AT_A);
      expect(newLinks([upper, line, lower, atA], NODES)).toEqual([
        {
          from: 'n1',
          to: 'n2',
          direction: 'bidirectional',
          path: LINE_PATH,
          strokes: [line, upper, lower, atA],
        },
      ]);
    });

    it('leaves out a V that is too long to be a head', () => {
      const line = stroke(1, LINE);
      const tooLong = stroke(2, pts([263, 6], [295, 30], [263, 54]));
      expect(newLinks([line, tooLong], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'undirected', path: LINE_PATH, strokes: [line] },
      ]);
    });

    it('leaves out a stroke that is not near either end', () => {
      const line = stroke(1, LINE);
      const tick = stroke(2, pts([195, 22], [205, 38]));
      const far = stroke(3, pts([600, 600], [610, 610]));
      expect(newLinks([line, tick, far], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'undirected', path: LINE_PATH, strokes: [line] },
      ]);
    });

    it('judges the length of a head against the length of its line', () => {
      // Two nodes 50 px apart and a 40 px line between them: a head may be 20 px long.
      const near: NodeBox = { id: 'n2', bounds: box(150, 0, 100, 60) };
      const line = stroke(1, pts([105, 30], [145, 30]));
      const vee = stroke(2, pts([133, 22], [145, 30], [133, 38]));
      const barb = stroke(2, pts([145, 30], [133, 22]));
      const short = [at(105, 30), at(145, 30)];
      expect(newLinks([line, vee], [A, near])).toEqual([
        { from: 'n1', to: 'n2', direction: 'undirected', path: short, strokes: [line] },
      ]);
      expect(newLinks([line, barb], [A, near])).toEqual([
        { from: 'n1', to: 'n2', direction: 'directed', path: short, strokes: [line, barb] },
      ]);
    });

    it('judges it against the line without the head drawn in the same stroke', () => {
      // 40 px of line and then 40 px of head at B: a separate head at A may still be only
      // 20 px long.
      const near: NodeBox = { id: 'n2', bounds: box(150, 0, 100, 60) };
      const arrow = stroke(1, pts([105, 30], [145, 30], [129, 18], [145, 30], [129, 42]));
      const vee = stroke(2, pts([117, 22], [105, 30], [117, 38]));
      expect(newLinks([arrow, vee], [A, near])).toEqual([
        {
          from: 'n1',
          to: 'n2',
          direction: 'directed',
          path: [at(105, 30), at(145, 30)],
          strokes: [arrow],
        },
      ]);
    });
  });

  describe('a head near the ends of two lines', () => {
    // Two lines that end 10 px apart on the left side of B: one from A, one from C.
    const fromA = pts([105, 25], [295, 25]);
    const fromC = pts([320, 195], [295, 35]);
    const pathFromA = [at(105, 25), at(295, 25)];
    const pathFromC = [at(320, 195), at(295, 35)];

    it('goes to the later line when that one is nearer', () => {
      const first = stroke(1, fromA);
      const second = stroke(2, fromC);
      const head = stroke(3, pts([283, 45], [293, 36]));
      expect(newLinks([first, second, head], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'undirected', path: pathFromA, strokes: [first] },
        { from: 'n3', to: 'n2', direction: 'directed', path: pathFromC, strokes: [second, head] },
      ]);
    });

    it('goes to the earlier line when that one is nearer', () => {
      const first = stroke(1, fromA);
      const second = stroke(2, fromC);
      const head = stroke(3, pts([283, 15], [293, 24]));
      expect(newLinks([first, second, head], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'directed', path: pathFromA, strokes: [first, head] },
        { from: 'n3', to: 'n2', direction: 'undirected', path: pathFromC, strokes: [second] },
      ]);
    });

    it('goes to the nearer line whichever was drawn first', () => {
      const first = stroke(1, fromC);
      const second = stroke(2, fromA);
      const head = stroke(3, pts([283, 45], [293, 36]));
      expect(newLinks([first, second, head], NODES)).toEqual([
        { from: 'n3', to: 'n2', direction: 'directed', path: pathFromC, strokes: [first, head] },
        { from: 'n1', to: 'n2', direction: 'undirected', path: pathFromA, strokes: [second] },
      ]);
    });

    it('goes to the earlier line when both are equally near', () => {
      const head = pts([283, 30], [290, 30]);
      expect(
        newLinks([stroke(1, fromA), stroke(2, fromC), stroke(3, head)], NODES).map(
          (found) => found.direction,
        ),
      ).toEqual(['directed', 'undirected']);
      expect(
        newLinks([stroke(1, fromC), stroke(2, fromA), stroke(3, head)], NODES).map(
          (found) => found.direction,
        ),
      ).toEqual(['directed', 'undirected']);
    });
  });

  describe('strokes that are not connections', () => {
    it('finds nothing among no strokes', () => {
      expect(newLinks([], NODES)).toEqual([]);
    });

    it('finds nothing without nodes', () => {
      expect(newLinks([stroke(1, LINE), stroke(2, HEAD_AT_B)], [])).toEqual([]);
    });

    it('leaves out a line with a loose end', () => {
      expect(newLinks([stroke(1, pts([105, 30], [200, 30]))], NODES)).toEqual([]);
      expect(newLinks([stroke(1, pts([200, 30], [295, 30]))], NODES)).toEqual([]);
      expect(newLinks([stroke(1, pts([150, 100], [250, 150]))], NODES)).toEqual([]);
    });

    it('leaves out a line from a node back to itself', () => {
      const loop = stroke(1, pts([50, 55], [50, 120], [90, 120], [90, 55]));
      expect(newLinks([loop], NODES)).toEqual([]);
    });

    it('leaves out a head whose line is not a connection', () => {
      const loose = stroke(1, pts([105, 30], [200, 30]));
      const head = stroke(2, pts([188, 22], [200, 30], [188, 38]));
      expect(newLinks([loose, head], NODES)).toEqual([]);
    });

    it('still finds the connections drawn around them', () => {
      const loose = stroke(1, pts([105, 30], [200, 100]));
      const line = stroke(2, LINE);
      const loop = stroke(3, pts([50, 55], [50, 120], [90, 120], [90, 55]));
      expect(newLinks([loose, line, loop], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'undirected', path: LINE_PATH, strokes: [line] },
      ]);
    });
  });

  describe('several connections', () => {
    it('returns them in the order their lines were drawn', () => {
      const down = stroke(1, pts([350, 65], [350, 195]));
      const across = stroke(2, LINE);
      expect(newLinks([down, across], NODES)).toEqual([
        {
          from: 'n2',
          to: 'n3',
          direction: 'undirected',
          path: [at(350, 65), at(350, 195)],
          strokes: [down],
        },
        { from: 'n1', to: 'n2', direction: 'undirected', path: LINE_PATH, strokes: [across] },
      ]);
    });

    it('makes each of two lines between the same nodes its own connection', () => {
      const upper = stroke(1, pts([105, 15], [295, 15]));
      const lower = stroke(2, pts([295, 45], [105, 45], [117, 37]));
      expect(newLinks([upper, lower], NODES)).toEqual([
        {
          from: 'n1',
          to: 'n2',
          direction: 'undirected',
          path: [at(105, 15), at(295, 15)],
          strokes: [upper],
        },
        {
          from: 'n2',
          to: 'n1',
          direction: 'directed',
          path: [at(295, 45), at(105, 45)],
          strokes: [lower],
        },
      ]);
    });

    it('gives each line its own separate head', () => {
      const headDown = stroke(1, pts([342, 183], [350, 195], [358, 183]));
      const across = stroke(2, LINE);
      const down = stroke(3, pts([350, 65], [350, 195]));
      const headAcross = stroke(4, HEAD_AT_B);
      expect(newLinks([headDown, across, down, headAcross], NODES)).toEqual([
        {
          from: 'n1',
          to: 'n2',
          direction: 'directed',
          path: LINE_PATH,
          strokes: [across, headAcross],
        },
        {
          from: 'n2',
          to: 'n3',
          direction: 'directed',
          path: [at(350, 65), at(350, 195)],
          strokes: [down, headDown],
        },
      ]);
    });
  });

  describe('simulated hand-drawn lines', () => {
    const from = at(103, 30);
    const to = at(297, 30);

    it.each([1, 2, 3])('finds an undirected connection (seed %i)', (seed) => {
      const strokes = sketchLine(createRng(seed), from, to).map((p, i) => stroke(i + 1, p));
      const found = newLinks(strokes, NODES);
      expect(found.map((c) => [c.from, c.to, c.direction, c.strokes])).toEqual([
        ['n1', 'n2', 'undirected', strokes],
      ]);
    });

    it.each(['same', 'separate', 'separate-two'] as const)(
      'finds a directed connection with a %s head',
      (head) => {
        const strokes = sketchArrow(createRng(4), from, to, { head }).map((p, i) =>
          stroke(i + 1, p),
        );
        const found = newLinks(strokes, NODES);
        expect(found.map((c) => [c.from, c.to, c.direction, c.strokes])).toEqual([
          ['n1', 'n2', 'directed', strokes],
        ]);
      },
    );

    it.each(['same', 'separate', 'separate-two'] as const)(
      'finds a bidirectional connection with %s heads',
      (head) => {
        const strokes = sketchArrow(createRng(5), from, to, { head, bothEnds: true }).map((p, i) =>
          stroke(i + 1, p),
        );
        const found = newLinks(strokes, NODES);
        expect(found.map((c) => [c.from, c.to, c.direction, c.strokes])).toEqual([
          ['n1', 'n2', 'bidirectional', strokes],
        ]);
      },
    );
  });
});

// specs/002-recognition-gaps, research R11: an arrowhead drawn on a line that an earlier
// conversion made a connection of.
describe('findConnections with connections that exist already', () => {
  /** The level line from A to B, already a connection. */
  const E1: ExistingLine = { id: 'e1', path: LINE_PATH };

  it('finds nothing when no stroke is near them', () => {
    expect(findConnections([], NODES, [E1])).toEqual({ connections: [], amendments: [] });
    expect(findConnections([stroke(1, pts([150, 150], [160, 160]))], NODES, [E1])).toEqual({
      connections: [],
      amendments: [],
    });
  });

  it('finds a V at the end of the path as an arrowhead at the to end', () => {
    const head = stroke(1, HEAD_AT_B);
    expect(findConnections([head], NODES, [E1])).toEqual({
      connections: [],
      amendments: [{ id: 'e1', strokes: [head], headAtFrom: false, headAtTo: true }],
    });
  });

  it('finds a V at the start of the path as an arrowhead at the from end', () => {
    const head = stroke(1, HEAD_AT_A);
    expect(findConnections([head], NODES, [E1])).toEqual({
      connections: [],
      amendments: [{ id: 'e1', strokes: [head], headAtFrom: true, headAtTo: false }],
    });
  });

  it('finds arrowheads at both ends in one pass, in drawing order', () => {
    const atB = stroke(1, HEAD_AT_B);
    const atA = stroke(2, HEAD_AT_A);
    expect(findConnections([atB, atA], NODES, [E1]).amendments).toEqual([
      { id: 'e1', strokes: [atB, atA], headAtFrom: true, headAtTo: true },
    ]);
    expect(findConnections([atA, atB], NODES, [E1]).amendments).toEqual([
      { id: 'e1', strokes: [atA, atB], headAtFrom: true, headAtTo: true },
    ]);
  });

  it('takes two separate barbs as one head, and a single barb as a head too', () => {
    const upper = stroke(1, UPPER_BARB_AT_B);
    const lower = stroke(2, LOWER_BARB_AT_B);
    expect(findConnections([upper, lower], NODES, [E1]).amendments).toEqual([
      { id: 'e1', strokes: [upper, lower], headAtFrom: false, headAtTo: true },
    ]);
    expect(findConnections([lower], NODES, [E1]).amendments).toEqual([
      { id: 'e1', strokes: [lower], headAtFrom: false, headAtTo: true },
    ]);
  });

  it('measures a bent connection at the first and last point of its path', () => {
    const bent: ExistingLine = { id: 'e7', path: [at(105, 30), at(200, 120), at(295, 30)] };
    const atB = stroke(1, HEAD_AT_B);
    const atCorner = stroke(2, pts([190, 110], [200, 120], [210, 110]));
    expect(findConnections([atB, atCorner], NODES, [bent]).amendments).toEqual([
      { id: 'e7', strokes: [atB], headAtFrom: false, headAtTo: true },
    ]);
  });

  describe('strokes that are no arrowhead of theirs', () => {
    const nothing = { connections: [], amendments: [] };

    it('leaves out a stroke longer than 60 px', () => {
      // 61 px in all, with its middle and one end right at the tip.
      const long = pts([295, 30], [295, 0], [295, 31]);
      const short = pts([295, 30], [295, 1], [295, 30]);
      expect(findConnections([stroke(1, long)], NODES, [E1])).toEqual(nothing);
      expect(findConnections([stroke(1, short)], NODES, [E1]).amendments).toHaveLength(1);
    });

    it('leaves out a stroke longer than half the connection', () => {
      // The path is 60 px long, so a head may be 30 px long: the 14.4 px barbs fit together,
      // and a V of 20 px barbs does not.
      const shortLine: ExistingLine = { id: 'e2', path: [at(235, 30), at(295, 30)] };
      const wide = pts([279, 18], [295, 30], [279, 42]);
      expect(findConnections([stroke(1, wide)], NODES, [shortLine])).toEqual(nothing);
      expect(findConnections([stroke(1, wide)], NODES, [E1]).amendments).toHaveLength(1);
      expect(findConnections([stroke(1, HEAD_AT_B)], NODES, [shortLine]).amendments).toHaveLength(
        1,
      );
    });

    it('leaves out a stroke whose middle is more than 30 px from the end', () => {
      // A barb that starts at the tip but reaches 64 px away from it: its middle is 32 px off.
      const far = pts([295, 30], [295, 94]);
      const near = pts([295, 30], [295, 88]);
      expect(findConnections([stroke(1, far)], NODES, [E1])).toEqual(nothing);
      expect(findConnections([stroke(1, near)], NODES, [E1]).amendments).toHaveLength(1);
    });

    it('leaves out a stroke that does not come within 12 px of the end', () => {
      // A short upright stroke 13 px before the tip, and one 12 px before it.
      const apart = pts([282, 22], [282, 38]);
      const touching = pts([283, 22], [283, 38]);
      expect(findConnections([stroke(1, apart)], NODES, [E1])).toEqual(nothing);
      expect(findConnections([stroke(1, touching)], NODES, [E1]).amendments).toHaveLength(1);
    });

    it('leaves out a stroke at the middle of the connection', () => {
      expect(
        findConnections([stroke(1, pts([190, 22], [200, 30], [190, 38]))], NODES, [E1]),
      ).toEqual(nothing);
    });

    it('never takes a stroke that is itself a line between two nodes', () => {
      // D lies 20 px under B. The short stroke from B to D passes 10 px from the end of a
      // connection that ends between them, and would fit there as a head.
      const D: NodeBox = { id: 'n4', bounds: box(300, 80, 100, 60) };
      const between: ExistingLine = { id: 'e3', path: [at(105, 70), at(340, 70)] };
      const short = stroke(1, pts([350, 62], [350, 78]));
      expect(findConnections([short], [A, B], [between]).amendments).toEqual([
        { id: 'e3', strokes: [short], headAtFrom: false, headAtTo: true },
      ]);
      expect(findConnections([short], [A, B, D], [between])).toEqual({
        connections: [
          {
            from: 'n2',
            to: 'n4',
            direction: 'undirected',
            path: [at(350, 62), at(350, 78)],
            strokes: [short],
          },
        ],
        amendments: [],
      });
    });

    it('changes nothing for a head at the end of a line that joins nothing', () => {
      // The line stops in mid air, so it is not a connection, and its head is nobody's.
      const loose = stroke(1, pts([105, 30], [200, 30]));
      const head = stroke(2, pts([188, 22], [200, 30], [188, 38]));
      expect(findConnections([loose, head], NODES, [])).toEqual(nothing);
      const elsewhere: ExistingLine = { id: 'e4', path: [at(350, 65), at(350, 195)] };
      expect(findConnections([loose, head], NODES, [elsewhere])).toEqual(nothing);
    });
  });

  describe('a head near the ends of two connections', () => {
    // Two connections that end 10 px apart on the left side of B: one from A, one from C.
    const fromA: ExistingLine = { id: 'e1', path: [at(105, 25), at(295, 25)] };
    const fromC: ExistingLine = { id: 'e2', path: [at(320, 195), at(295, 35)] };
    const lower = stroke(1, pts([283, 45], [293, 36]));
    const upper = stroke(1, pts([283, 15], [293, 24]));
    const level = stroke(1, pts([283, 30], [290, 30]));

    it('goes to the nearer one, whichever comes first', () => {
      for (const existing of [
        [fromA, fromC],
        [fromC, fromA],
      ]) {
        expect(findConnections([lower], NODES, existing).amendments).toEqual([
          { id: 'e2', strokes: [lower], headAtFrom: false, headAtTo: true },
        ]);
        expect(findConnections([upper], NODES, existing).amendments).toEqual([
          { id: 'e1', strokes: [upper], headAtFrom: false, headAtTo: true },
        ]);
      }
    });

    it('goes to the earlier one when both are equally near', () => {
      expect(findConnections([level], NODES, [fromA, fromC]).amendments.map((a) => a.id)).toEqual([
        'e1',
      ]);
      expect(findConnections([level], NODES, [fromC, fromA]).amendments.map((a) => a.id)).toEqual([
        'e2',
      ]);
    });

    it('lists the amendments in the order of the connections, not of the strokes', () => {
      const second = stroke(2, pts([283, 15], [293, 24]));
      expect(
        findConnections([lower, second], NODES, [fromA, fromC]).amendments.map((a) => a.id),
      ).toEqual(['e1', 'e2']);
      expect(
        findConnections([lower, second], NODES, [fromC, fromA]).amendments.map((a) => a.id),
      ).toEqual(['e2', 'e1']);
    });
  });

  describe('a head near the end of a new line and the end of a connection', () => {
    // As above, but one of the two lines is drawn in this pass.
    const pathFromA = [at(105, 25), at(295, 25)];
    const pathFromC = [at(320, 195), at(295, 35)];
    const lineFromA = stroke(1, pts([105, 25], [295, 25]));
    const lineFromC = stroke(1, pts([320, 195], [295, 35]));
    const lower = stroke(2, pts([283, 45], [293, 36]));
    const upper = stroke(2, pts([283, 15], [293, 24]));
    const level = stroke(2, pts([283, 30], [290, 30]));

    it('goes to the connection when that is nearer', () => {
      const found = findConnections([lineFromA, lower], NODES, [{ id: 'e1', path: pathFromC }]);
      expect(found.connections.map((link) => [link.direction, link.strokes.length])).toEqual([
        ['undirected', 1],
      ]);
      expect(found.amendments).toEqual([
        { id: 'e1', strokes: [lower], headAtFrom: false, headAtTo: true },
      ]);
    });

    it('goes to the new line when that is nearer', () => {
      const found = findConnections([lineFromA, upper], NODES, [{ id: 'e1', path: pathFromC }]);
      expect(found.connections.map((link) => [link.direction, link.strokes.length])).toEqual([
        ['directed', 2],
      ]);
      expect(found.amendments).toEqual([]);
    });

    it('goes to the new line when both are equally near', () => {
      const first = findConnections([lineFromA, level], NODES, [{ id: 'e1', path: pathFromC }]);
      expect(first.connections.map((link) => link.direction)).toEqual(['directed']);
      expect(first.amendments).toEqual([]);
      const second = findConnections([lineFromC, level], NODES, [{ id: 'e1', path: pathFromA }]);
      expect(second.connections.map((link) => link.direction)).toEqual(['directed']);
      expect(second.amendments).toEqual([]);
    });
  });

  it('gives a new line and an earlier connection each their own head in one pass', () => {
    const bToC = stroke(1, pts([350, 65], [350, 195]));
    const headAtC = stroke(2, pts([342, 183], [350, 195], [358, 183]));
    const headAtB = stroke(3, HEAD_AT_B);
    expect(findConnections([bToC, headAtC, headAtB], NODES, [E1])).toEqual({
      connections: [
        {
          from: 'n2',
          to: 'n3',
          direction: 'directed',
          path: [at(350, 65), at(350, 195)],
          strokes: [bToC, headAtC],
        },
      ],
      amendments: [{ id: 'e1', strokes: [headAtB], headAtFrom: false, headAtTo: true }],
    });
  });

  it('finds the same thing every time', () => {
    const strokes = [stroke(1, HEAD_AT_B), stroke(2, HEAD_AT_A)];
    expect(findConnections(strokes, NODES, [E1])).toEqual(findConnections(strokes, NODES, [E1]));
  });
});

// specs/002-recognition-gaps, User Story 4 (research R14): within the pass that finds it, a
// shape drawn at an angle is known by its straightened box and its turn.
describe('a node with a turn', () => {
  // A bar of 200 by 60 about (200, 200), drawn turned by 45 degrees clockwise.
  const PIVOT = at(200, 200);
  const QUARTER = Math.PI / 4;
  const upright: NodeBox = { id: 'n1', bounds: box(100, 170, 200, 60) };
  const bar: NodeBox = { ...upright, turn: { pivot: PIVOT, radians: QUARTER } };
  /** Where a point of the upright bar lies in the drawing. */
  const asDrawn = (x: number, y: number, radians = QUARTER): Vec =>
    rotateAround(at(x, y), PIVOT, radians);

  describe('attachTo', () => {
    it('attaches a point on the outline as it was drawn', () => {
      // The middle of the bar's far end, of a long side, and a corner.
      expect(attachTo(asDrawn(300, 200), [bar])).toBe('n1');
      expect(attachTo(asDrawn(200, 170), [bar])).toBe('n1');
      expect(attachTo(asDrawn(100, 230), [bar])).toBe('n1');
      expect(attachTo(asDrawn(250, 200), [bar])).toBe('n1');
      // None of them is in reach of the upright box.
      expect(attachTo(asDrawn(300, 200), [upright])).toBeNull();
      expect(attachTo(asDrawn(100, 230), [upright])).toBeNull();
    });

    it('does not attach a point in an empty corner of the box around the slanted bar', () => {
      // The bar as drawn reaches from 108 to 292 both ways; these are inside that square.
      expect(attachTo(at(285, 115), [bar])).toBeNull();
      expect(attachTo(at(115, 285), [bar])).toBeNull();
    });

    it('does not attach a point where only the upright box is', () => {
      expect(attachTo(at(295, 200), [upright])).toBe('n1');
      expect(attachTo(at(295, 200), [bar])).toBeNull();
      expect(attachTo(at(105, 200), [bar])).toBeNull();
    });

    it('gives the margin around the outline as it was drawn', () => {
      // 12 px beyond the far end attaches; a little more does not.
      expect(attachTo(asDrawn(312, 200), [bar])).toBe('n1');
      expect(attachTo(asDrawn(312.5, 200), [bar])).toBeNull();
      expect(attachTo(asDrawn(200, 158), [bar])).toBe('n1');
      expect(attachTo(asDrawn(200, 157.5), [bar])).toBeNull();
    });

    it('turns the way the drawing is turned, not the other way', () => {
      const other: NodeBox = { ...upright, turn: { pivot: PIVOT, radians: -QUARTER } };
      expect(attachTo(asDrawn(300, 200), [other])).toBeNull();
      expect(attachTo(asDrawn(300, 200, -QUARTER), [other])).toBe('n1');
      expect(attachTo(asDrawn(300, 200, -QUARTER), [bar])).toBeNull();
    });

    it('turns about the pivot it is given', () => {
      const elsewhere: NodeBox = { ...upright, turn: { pivot: at(100, 170), radians: QUARTER } };
      // About the box's corner, the far end of the bar lies somewhere else.
      const end = rotateAround(at(300, 200), at(100, 170), QUARTER);
      expect(attachTo(end, [elsewhere])).toBe('n1');
      expect(attachTo(end, [bar])).toBeNull();
      expect(attachTo(asDrawn(300, 200), [elsewhere])).toBeNull();
    });

    it('is the same as no turn when the turn is nothing', () => {
      const still: NodeBox = { ...upright, turn: { pivot: PIVOT, radians: 0 } };
      for (const point of [at(295, 200), at(312, 200), at(312.5, 200), at(88, 158), at(200, 100)]) {
        expect(attachTo(point, [still])).toBe(attachTo(point, [upright]));
      }
    });

    it('measures how near a point is where it lies once turned back', () => {
      // 2 px beyond the far end of the bar as drawn, at about (272.1, 272.1), and 4.9 px
      // from another node. From the upright box the point is 42 px away.
      const near: NodeBox = { id: 'n2', bounds: box(277, 250, 100, 60) };
      expect(attachTo(asDrawn(302, 200), [bar, near])).toBe('n1');
      expect(attachTo(asDrawn(302, 200), [near, bar])).toBe('n1');
      // 10 px beyond the end, at about (277.8, 277.8), the other node is nearer.
      const nearer: NodeBox = { id: 'n2', bounds: box(280, 250, 100, 60) };
      expect(attachTo(asDrawn(310, 200), [bar, nearer])).toBe('n2');
    });

    it('tells two nodes that both hold the point apart by their middles, turned back too', () => {
      // A bar turned about its corner, so that turning changes how far its middle is.
      const cornered: NodeBox = { ...upright, turn: { pivot: at(100, 170), radians: QUARTER } };
      const point = rotateAround(at(290, 200), at(100, 170), QUARTER);
      // Turned back, the point is 90 px from the bar's middle. As drawn it is 113 px from it.
      const around = (distance: number): NodeBox => ({
        id: 'n2',
        bounds: box(point.x - distance - 200, point.y - 200, 400, 400),
      });
      expect(attachTo(point, [cornered, around(100)])).toBe('n1');
      expect(attachTo(point, [cornered, around(80)])).toBe('n2');
    });
  });

  describe('lines', () => {
    const B: NodeBox = { id: 'n2', bounds: box(400, 300, 100, 60) };
    const end = asDrawn(302, 200);
    const line = stroke(1, pts([end.x, end.y], [396, 330]));

    it('joins the slanted bar and another node by a line from its outline (FR-070)', () => {
      expect(joinsTwoNodes(line, [bar, B])).toBe(true);
      expect(joinsTwoNodes(line, [upright, B])).toBe(false);
      const [found] = newLinks([line], [bar, B]);
      expect(found).toMatchObject({ from: 'n1', to: 'n2', direction: 'undirected' });
      expect(found!.path).toEqual([end, at(396, 330)]);
    });

    it('leaves a line that ends in an empty corner of the box around the bar', () => {
      const stray = stroke(1, pts([285, 115], [396, 330]));
      expect(joinsTwoNodes(stray, [bar, B])).toBe(false);
      expect(newLinks([stray], [bar, B])).toEqual([]);
    });

    it('joins two slanted bars', () => {
      const second: NodeBox = {
        id: 'n2',
        bounds: box(500, 170, 200, 60),
        turn: { pivot: at(600, 200), radians: -QUARTER },
      };
      const from = asDrawn(300, 200);
      const to = rotateAround(at(500, 200), at(600, 200), -QUARTER);
      const between = stroke(1, pts([from.x, from.y], [to.x, to.y]));
      expect(newLinks([between], [bar, second])).toHaveLength(1);
      expect(newLinks([between], [upright, { id: 'n2', bounds: second.bounds }])).toEqual([]);
    });
  });
});
