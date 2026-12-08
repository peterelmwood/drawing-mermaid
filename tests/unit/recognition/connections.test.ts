import { describe, expect, it } from 'vitest';
import type { Vec } from '../../../src/core/geometry';
import {
  attachMargin,
  attachTo,
  findConnections,
  joinsTwoNodes,
  type NodeBox,
} from '../../../src/core/recognition/connections';
import { ATTACH_MARGIN_PX, ATTACH_MARGIN_RATIO } from '../../../src/core/recognition/thresholds';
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
      expect(findConnections([line], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'undirected', path: LINE_PATH, strokes: [line] },
      ]);
    });

    it('is directed towards a head at the end', () => {
      const arrow = stroke(1, [...LINE, ...pts([283, 22], [295, 30], [283, 38])]);
      expect(findConnections([arrow], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'directed', path: LINE_PATH, strokes: [arrow] },
      ]);
    });

    it('is directed towards a head at the start, with the ends and the path turned round', () => {
      const arrow = stroke(1, [...pts([117, 22], [105, 30], [117, 38]), ...LINE]);
      expect(findConnections([arrow], NODES)).toEqual([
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
      expect(findConnections([arrow], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'bidirectional', path: LINE_PATH, strokes: [arrow] },
      ]);
    });

    it('keeps the corners of a bent line in the path', () => {
      const bent = stroke(1, pts([105, 30], [200, 30], [200, 230], [295, 230], [283, 222]));
      expect(findConnections([bent], NODES)).toEqual([
        {
          from: 'n1',
          to: 'n3',
          direction: 'directed',
          path: [at(105, 30), at(200, 30), at(200, 230), at(295, 230)],
          strokes: [bent],
        },
      ]);
      const backwards = stroke(1, pts([117, 38], [105, 30], [200, 30], [200, 230], [295, 230]));
      expect(findConnections([backwards], NODES)).toEqual([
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
      expect(findConnections([line, head], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'directed', path: LINE_PATH, strokes: [line, head] },
      ]);
    });

    it('turns a line round with a V at its start', () => {
      const line = stroke(1, LINE);
      const head = stroke(2, HEAD_AT_A);
      expect(findConnections([line, head], NODES)).toEqual([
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
      expect(findConnections([line, upper, lower], NODES)).toEqual([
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
      expect(findConnections([line, atB, atA], NODES)).toEqual([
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
      expect(findConnections([arrow, atA], NODES)).toEqual([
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
      expect(findConnections([backwards, atB], NODES)).toEqual([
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
      expect(findConnections([upper, line, lower, atA], NODES)).toEqual([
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
      expect(findConnections([line, tooLong], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'undirected', path: LINE_PATH, strokes: [line] },
      ]);
    });

    it('leaves out a stroke that is not near either end', () => {
      const line = stroke(1, LINE);
      const tick = stroke(2, pts([195, 22], [205, 38]));
      const far = stroke(3, pts([600, 600], [610, 610]));
      expect(findConnections([line, tick, far], NODES)).toEqual([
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
      expect(findConnections([line, vee], [A, near])).toEqual([
        { from: 'n1', to: 'n2', direction: 'undirected', path: short, strokes: [line] },
      ]);
      expect(findConnections([line, barb], [A, near])).toEqual([
        { from: 'n1', to: 'n2', direction: 'directed', path: short, strokes: [line, barb] },
      ]);
    });

    it('judges it against the line without the head drawn in the same stroke', () => {
      // 40 px of line and then 40 px of head at B: a separate head at A may still be only
      // 20 px long.
      const near: NodeBox = { id: 'n2', bounds: box(150, 0, 100, 60) };
      const arrow = stroke(1, pts([105, 30], [145, 30], [129, 18], [145, 30], [129, 42]));
      const vee = stroke(2, pts([117, 22], [105, 30], [117, 38]));
      expect(findConnections([arrow, vee], [A, near])).toEqual([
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
      expect(findConnections([first, second, head], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'undirected', path: pathFromA, strokes: [first] },
        { from: 'n3', to: 'n2', direction: 'directed', path: pathFromC, strokes: [second, head] },
      ]);
    });

    it('goes to the earlier line when that one is nearer', () => {
      const first = stroke(1, fromA);
      const second = stroke(2, fromC);
      const head = stroke(3, pts([283, 15], [293, 24]));
      expect(findConnections([first, second, head], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'directed', path: pathFromA, strokes: [first, head] },
        { from: 'n3', to: 'n2', direction: 'undirected', path: pathFromC, strokes: [second] },
      ]);
    });

    it('goes to the nearer line whichever was drawn first', () => {
      const first = stroke(1, fromC);
      const second = stroke(2, fromA);
      const head = stroke(3, pts([283, 45], [293, 36]));
      expect(findConnections([first, second, head], NODES)).toEqual([
        { from: 'n3', to: 'n2', direction: 'directed', path: pathFromC, strokes: [first, head] },
        { from: 'n1', to: 'n2', direction: 'undirected', path: pathFromA, strokes: [second] },
      ]);
    });

    it('goes to the earlier line when both are equally near', () => {
      const head = pts([283, 30], [290, 30]);
      expect(
        findConnections([stroke(1, fromA), stroke(2, fromC), stroke(3, head)], NODES).map(
          (found) => found.direction,
        ),
      ).toEqual(['directed', 'undirected']);
      expect(
        findConnections([stroke(1, fromC), stroke(2, fromA), stroke(3, head)], NODES).map(
          (found) => found.direction,
        ),
      ).toEqual(['directed', 'undirected']);
    });
  });

  describe('strokes that are not connections', () => {
    it('finds nothing among no strokes', () => {
      expect(findConnections([], NODES)).toEqual([]);
    });

    it('finds nothing without nodes', () => {
      expect(findConnections([stroke(1, LINE), stroke(2, HEAD_AT_B)], [])).toEqual([]);
    });

    it('leaves out a line with a loose end', () => {
      expect(findConnections([stroke(1, pts([105, 30], [200, 30]))], NODES)).toEqual([]);
      expect(findConnections([stroke(1, pts([200, 30], [295, 30]))], NODES)).toEqual([]);
      expect(findConnections([stroke(1, pts([150, 100], [250, 150]))], NODES)).toEqual([]);
    });

    it('leaves out a line from a node back to itself', () => {
      const loop = stroke(1, pts([50, 55], [50, 120], [90, 120], [90, 55]));
      expect(findConnections([loop], NODES)).toEqual([]);
    });

    it('leaves out a head whose line is not a connection', () => {
      const loose = stroke(1, pts([105, 30], [200, 30]));
      const head = stroke(2, pts([188, 22], [200, 30], [188, 38]));
      expect(findConnections([loose, head], NODES)).toEqual([]);
    });

    it('still finds the connections drawn around them', () => {
      const loose = stroke(1, pts([105, 30], [200, 100]));
      const line = stroke(2, LINE);
      const loop = stroke(3, pts([50, 55], [50, 120], [90, 120], [90, 55]));
      expect(findConnections([loose, line, loop], NODES)).toEqual([
        { from: 'n1', to: 'n2', direction: 'undirected', path: LINE_PATH, strokes: [line] },
      ]);
    });
  });

  describe('several connections', () => {
    it('returns them in the order their lines were drawn', () => {
      const down = stroke(1, pts([350, 65], [350, 195]));
      const across = stroke(2, LINE);
      expect(findConnections([down, across], NODES)).toEqual([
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
      expect(findConnections([upper, lower], NODES)).toEqual([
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
      expect(findConnections([headDown, across, down, headAcross], NODES)).toEqual([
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
      const found = findConnections(strokes, NODES);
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
        const found = findConnections(strokes, NODES);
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
        const found = findConnections(strokes, NODES);
        expect(found.map((c) => [c.from, c.to, c.direction, c.strokes])).toEqual([
          ['n1', 'n2', 'bidirectional', strokes],
        ]);
      },
    );
  });
});
