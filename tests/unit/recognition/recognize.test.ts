import { describe, expect, it } from 'vitest';
import { center, type Bounds, type Vec } from '../../../src/core/geometry';
import {
  applyCommand,
  emptyDocument,
  emptyState,
  perform,
  revertCommand,
  undo,
  validateDocument,
  type ConvertCommand,
  type EditState,
  type Point,
} from '../../../src/core/model';
import { recognize } from '../../../src/core/recognition/recognize';
import { box, drawn, pts, timed, unwrap } from '../../support/builders';
import { buildScene, link, shape } from '../../support/scene';
import { createRng, sketchScribble } from '../../support/sketch';

// --- Ideal strokes, drawn with a ruler: a point every two pixels or so. ---

/** Points along a polyline, with every vertex included. */
function along(vertices: readonly Vec[]): Point[] {
  const points: Vec[] = [];
  for (let i = 1; i < vertices.length; i++) {
    const a = vertices[i - 1]!;
    const b = vertices[i]!;
    const count = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 2));
    for (let k = 0; k < count; k++) {
      points.push({ x: a.x + ((b.x - a.x) * k) / count, y: a.y + ((b.y - a.y) * k) / count });
    }
  }
  points.push(vertices[vertices.length - 1]!);
  return timed(points);
}

/** The corners of a box, clockwise from the top left. */
function corners(b: Bounds): [Vec, Vec, Vec, Vec] {
  return [
    { x: b.x, y: b.y },
    { x: b.x + b.width, y: b.y },
    { x: b.x + b.width, y: b.y + b.height },
    { x: b.x, y: b.y + b.height },
  ];
}

/** A rectangle drawn in one stroke. */
function rectangle(b: Bounds): Point[] {
  const [a, c, d, e] = corners(b);
  return along([a, c, d, e, a]);
}

/** The four sides of a rectangle, one stroke each: top, right, bottom, left. */
function sides(b: Bounds): [Point[], Point[], Point[], Point[]] {
  const [a, c, d, e] = corners(b);
  return [along([a, c]), along([c, d]), along([d, e]), along([e, a])];
}

/** A rectangle as two strokes: top and right, then bottom and left. */
function halves(b: Bounds): [Point[], Point[]] {
  const [a, c, d, e] = corners(b);
  return [along([a, c, d]), along([d, e, a])];
}

function diamond(b: Bounds): Point[] {
  const middle = center(b);
  const top = { x: middle.x, y: b.y };
  return along([
    top,
    { x: b.x + b.width, y: middle.y },
    { x: middle.x, y: b.y + b.height },
    { x: b.x, y: middle.y },
    top,
  ]);
}

function ellipse(b: Bounds): Point[] {
  const middle = center(b);
  const points: Vec[] = [];
  for (let i = 0; i <= 360; i++) {
    const angle = (2 * Math.PI * i) / 360;
    points.push({
      x: middle.x + (b.width / 2) * Math.cos(angle),
      y: middle.y + (b.height / 2) * Math.sin(angle),
    });
  }
  return timed(points);
}

/** The curve `|u|^4 + |v|^4 = 1` filling a square box: a rounded rectangle. */
function squircle(b: Bounds): Point[] {
  const middle = center(b);
  const points: Vec[] = [];
  for (let i = 0; i <= 360; i++) {
    const angle = (2 * Math.PI * i) / 360;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    points.push({
      x: middle.x + (b.width / 2) * Math.sign(cos) * Math.sqrt(Math.abs(cos)),
      y: middle.y + (b.height / 2) * Math.sign(sin) * Math.sqrt(Math.abs(sin)),
    });
  }
  return timed(points);
}

// Where things are drawn in most of these tests.
const A = box(100, 100, 120, 80);
const B = box(400, 100, 120, 80);
const C = box(400, 300, 120, 80);
/** A level line from just right of A to just left of B. */
const A_TO_B = pts([225, 140], [395, 140]);
const A_TO_B_PATH: Vec[] = [
  { x: 225, y: 140 },
  { x: 395, y: 140 },
];
/** The same line with an arrowhead at B, drawn without lifting. */
const ARROW_A_TO_B = pts([225, 140], [395, 140], [383, 132], [395, 140], [383, 148]);
/** An arrowhead at the B end of that line, as its own stroke. */
const HEAD_AT_B = pts([383, 132], [395, 140], [383, 148]);
const B_TO_C = pts([460, 185], [460, 295]);

/**
 * Runs recognition on the state and performs the command, checking on the way that the
 * command applies cleanly, leaves a valid document, and can be reverted.
 */
function convert(state: EditState): { state: EditState; command: ConvertCommand } {
  const command = recognize(state.document);
  if (command === null) {
    throw new Error('expected something to be recognized');
  }
  const applied = unwrap(applyCommand(state.document, command));
  expect(validateDocument(applied)).toEqual({ ok: true, value: applied });
  const reverted = unwrap(revertCommand(applied, command));
  expect(reverted.nodes).toEqual(state.document.nodes);
  expect(reverted.connections).toEqual(state.document.connections);
  expect(reverted.nextIds).toEqual(state.document.nextIds);
  return { state: unwrap(perform(state, command)), command };
}

describe('recognize', () => {
  describe('when there is nothing to convert', () => {
    it('returns null for an empty document', () => {
      expect(recognize(emptyDocument())).toBeNull();
    });

    it('returns null when nothing is recognizable', () => {
      const scribble = sketchScribble(createRng(1), { x: 300, y: 300 }, 120);
      const state = drawn([...scribble, pts([100, 100], [200, 130]), pts([50, 50], [60, 58])]);
      expect(recognize(state.document)).toBeNull();
    });

    it('returns null for a closed outline that is too small to be a shape', () => {
      expect(recognize(drawn([rectangle(box(100, 100, 20, 20))]).document)).toBeNull();
    });

    it('returns null when every stroke is already converted', () => {
      const { state } = convert(drawn([rectangle(A), rectangle(B), A_TO_B]));
      expect(state.document.nodes).toHaveLength(2);
      expect(state.document.connections).toHaveLength(1);
      expect(recognize(state.document)).toBeNull();
    });

    it('returns null when every stroke is held', () => {
      const { state } = convert(drawn([rectangle(A), rectangle(B), A_TO_B]));
      const undone = unwrap(undo(state));
      expect(undone.document.strokes.map((s) => s.held)).toEqual([true, true, true]);
      expect(recognize(undone.document)).toBeNull();
    });
  });

  describe('the command', () => {
    it('records one rectangle as one node', () => {
      const state = drawn([rectangle(A)]);
      expect(recognize(state.document)).toEqual({
        kind: 'convert',
        conversion: { id: 'c1', strokeIds: ['s1'], nodeIds: ['n1'], connectionIds: [] },
        nodes: [{ id: 'n1', shape: 'rectangle', bounds: A, label: null, strokeIds: ['s1'] }],
        connections: [],
      });
      convert(state);
    });

    it('records two nodes and the arrow between them', () => {
      const state = drawn([rectangle(A), diamond(B), ARROW_A_TO_B]);
      expect(recognize(state.document)).toEqual({
        kind: 'convert',
        conversion: {
          id: 'c1',
          strokeIds: ['s1', 's2', 's3'],
          nodeIds: ['n1', 'n2'],
          connectionIds: ['e1'],
        },
        nodes: [
          { id: 'n1', shape: 'rectangle', bounds: A, label: null, strokeIds: ['s1'] },
          { id: 'n2', shape: 'diamond', bounds: B, label: null, strokeIds: ['s2'] },
        ],
        connections: [
          {
            id: 'e1',
            from: 'n1',
            to: 'n2',
            direction: 'directed',
            label: null,
            path: A_TO_B_PATH,
            strokeIds: ['s3'],
          },
        ],
      });
      convert(state);
    });

    it('names each of the four shapes', () => {
      const square = box(100, 300, 100, 100);
      const state = drawn([rectangle(A), ellipse(B), diamond(C), squircle(square)]);
      const { command } = convert(state);
      expect(command.nodes).toEqual([
        { id: 'n1', shape: 'rectangle', bounds: A, label: null, strokeIds: ['s1'] },
        { id: 'n2', shape: 'circle', bounds: B, label: null, strokeIds: ['s2'] },
        { id: 'n3', shape: 'diamond', bounds: C, label: null, strokeIds: ['s3'] },
        { id: 'n4', shape: 'rounded', bounds: square, label: null, strokeIds: ['s4'] },
      ]);
      expect(command.connections).toEqual([]);
    });

    it('records a connection on its own when only a line is new', () => {
      const first = convert(drawn([rectangle(A), rectangle(B)]));
      const state = drawn([A_TO_B], first.state);
      expect(recognize(state.document)).toEqual({
        kind: 'convert',
        conversion: { id: 'c2', strokeIds: ['s3'], nodeIds: [], connectionIds: ['e1'] },
        nodes: [],
        connections: [
          {
            id: 'e1',
            from: 'n1',
            to: 'n2',
            direction: 'undirected',
            label: null,
            path: A_TO_B_PATH,
            strokeIds: ['s3'],
          },
        ],
      });
      convert(state);
    });

    it('continues every kind of id from where the document is', () => {
      const first = convert(drawn([rectangle(A), rectangle(B), A_TO_B]));
      expect(first.state.document.nextIds).toEqual({
        stroke: 4,
        node: 3,
        connection: 2,
        conversion: 2,
      });
      const second = convert(drawn([rectangle(C), B_TO_C], first.state));
      expect(second.command).toEqual({
        kind: 'convert',
        conversion: { id: 'c2', strokeIds: ['s4', 's5'], nodeIds: ['n3'], connectionIds: ['e2'] },
        nodes: [{ id: 'n3', shape: 'rectangle', bounds: C, label: null, strokeIds: ['s4'] }],
        connections: [
          {
            id: 'e2',
            from: 'n2',
            to: 'n3',
            direction: 'undirected',
            label: null,
            path: [
              { x: 460, y: 185 },
              { x: 460, y: 295 },
            ],
            strokeIds: ['s5'],
          },
        ],
      });
      const D = box(100, 300, 120, 80);
      const third = convert(
        drawn([ellipse(D), pts([160, 185], [160, 295]), pts([225, 340], [395, 340])], second.state),
      );
      expect(third.command.conversion).toEqual({
        id: 'c3',
        strokeIds: ['s6', 's7', 's8'],
        nodeIds: ['n4'],
        connectionIds: ['e3', 'e4'],
      });
      expect(third.command.nodes.map((n) => n.id)).toEqual(['n4']);
      expect(third.command.connections.map((c) => [c.id, c.from, c.to])).toEqual([
        ['e3', 'n1', 'n4'],
        ['e4', 'n4', 'n3'],
      ]);
      expect(third.state.document.nextIds).toEqual({
        stroke: 9,
        node: 5,
        connection: 5,
        conversion: 4,
      });
    });

    it('lists the converted strokes once each, in drawing order, and leaves the others out', () => {
      // The line first, then a scribble, then the two shapes right to left, then the head.
      const scribble = sketchScribble(createRng(2), { x: 300, y: 400 }, 120);
      const state = drawn([A_TO_B, ...scribble, rectangle(B), rectangle(A), HEAD_AT_B]);
      const { command, state: after } = convert(state);
      expect(command).toEqual({
        kind: 'convert',
        conversion: {
          id: 'c1',
          strokeIds: ['s1', 's3', 's4', 's5'],
          nodeIds: ['n1', 'n2'],
          connectionIds: ['e1'],
        },
        nodes: [
          { id: 'n1', shape: 'rectangle', bounds: B, label: null, strokeIds: ['s3'] },
          { id: 'n2', shape: 'rectangle', bounds: A, label: null, strokeIds: ['s4'] },
        ],
        connections: [
          {
            id: 'e1',
            from: 'n2',
            to: 'n1',
            direction: 'directed',
            label: null,
            path: A_TO_B_PATH,
            strokeIds: ['s1', 's5'],
          },
        ],
      });
      // The scribble is still there, unchanged and unconverted (FR-014).
      expect(after.document.strokes).toEqual(state.document.strokes);
      expect(recognize(after.document)).toBeNull();
    });

    it('is the same every time for the same document (FR-009)', () => {
      const scribble = sketchScribble(createRng(3), { x: 300, y: 400 }, 120);
      const [top, right, bottom, left] = sides(C);
      const state = drawn([
        left,
        ARROW_A_TO_B,
        top,
        ...scribble,
        ellipse(B),
        bottom,
        diamond(A),
        right,
        B_TO_C,
      ]);
      const first = recognize(state.document);
      expect(first).not.toBeNull();
      expect(first!.nodes.map((n) => [n.id, n.shape, n.strokeIds])).toEqual([
        ['n1', 'rectangle', ['s1', 's3', 's6', 's8']],
        ['n2', 'circle', ['s5']],
        ['n3', 'diamond', ['s7']],
      ]);
      expect(first!.connections.map((c) => [c.id, c.from, c.to, c.direction, c.strokeIds])).toEqual(
        [
          ['e1', 'n3', 'n2', 'directed', ['s2']],
          ['e2', 'n2', 'n1', 'undirected', ['s9']],
        ],
      );
      expect(first!.conversion.strokeIds).toEqual(['s1', 's2', 's3', 's5', 's6', 's7', 's8', 's9']);
      expect(recognize(state.document)).toEqual(first);
      expect(recognize(structuredClone(state.document))).toEqual(first);
      convert(state);
    });
  });

  describe('shapes made of several strokes (FR-011)', () => {
    it('recognizes a rectangle drawn as two halves', () => {
      const { command } = convert(drawn(halves(A)));
      expect(command.nodes).toEqual([
        { id: 'n1', shape: 'rectangle', bounds: A, label: null, strokeIds: ['s1', 's2'] },
      ]);
      expect(command.conversion.strokeIds).toEqual(['s1', 's2']);
    });

    it('recognizes a rectangle drawn as four sides in any order', () => {
      const [top, right, bottom, left] = sides(A);
      const { command } = convert(drawn([bottom, top, left, right]));
      expect(command.nodes).toEqual([
        {
          id: 'n1',
          shape: 'rectangle',
          bounds: A,
          label: null,
          strokeIds: ['s1', 's2', 's3', 's4'],
        },
      ]);
    });

    it('numbers nodes by their first stroke, even when a shape is finished later', () => {
      // Half a rectangle, then a whole circle, then the other half of the rectangle.
      const [upper, lower] = halves(A);
      const { command } = convert(drawn([upper, ellipse(B), lower]));
      expect(command.nodes).toEqual([
        { id: 'n1', shape: 'rectangle', bounds: A, label: null, strokeIds: ['s1', 's3'] },
        { id: 'n2', shape: 'circle', bounds: B, label: null, strokeIds: ['s2'] },
      ]);
      expect(command.conversion).toEqual({
        id: 'c1',
        strokeIds: ['s1', 's2', 's3'],
        nodeIds: ['n1', 'n2'],
        connectionIds: [],
      });
    });

    it('numbers a one-stroke shape first when it was begun first', () => {
      const [upper, lower] = halves(A);
      const { command } = convert(drawn([ellipse(B), upper, lower]));
      expect(command.nodes.map((n) => [n.id, n.shape, n.strokeIds])).toEqual([
        ['n1', 'circle', ['s1']],
        ['n2', 'rectangle', ['s2', 's3']],
      ]);
    });

    it('finishes a shape whose first three sides were drawn before an earlier pause (FR-008)', () => {
      const [top, right, bottom, left] = sides(A);
      const threeSides = drawn([top, right, bottom]);
      expect(recognize(threeSides.document)).toBeNull();

      const { command } = convert(drawn([left], threeSides));
      expect(command).toEqual({
        kind: 'convert',
        conversion: {
          id: 'c1',
          strokeIds: ['s1', 's2', 's3', 's4'],
          nodeIds: ['n1'],
          connectionIds: [],
        },
        nodes: [
          {
            id: 'n1',
            shape: 'rectangle',
            bounds: A,
            label: null,
            strokeIds: ['s1', 's2', 's3', 's4'],
          },
        ],
        connections: [],
      });
    });

    it('leaves strokes that join into an outline that is not a shape in the sketch', () => {
      const triangle = [
        pts([100, 300], [200, 300]),
        pts([200, 300], [150, 380]),
        pts([150, 380], [100, 300]),
      ];
      expect(recognize(drawn(triangle).document)).toBeNull();
      // Two halves of a square that is too small.
      expect(recognize(drawn(halves(box(100, 100, 20, 20))).document)).toBeNull();
      // And they do not get in the way of what is a shape.
      const { command } = convert(drawn([...triangle, rectangle(A), ...halves(B)]));
      expect(command.nodes).toEqual([
        { id: 'n1', shape: 'rectangle', bounds: A, label: null, strokeIds: ['s4'] },
        { id: 'n2', shape: 'rectangle', bounds: B, label: null, strokeIds: ['s5', 's6'] },
      ]);
      expect(command.conversion.strokeIds).toEqual(['s4', 's5', 's6']);
    });

    it('attaches a line to a shape made of several strokes in the same pass', () => {
      const [upper, lower] = halves(B);
      const { command } = convert(drawn([rectangle(A), upper, ARROW_A_TO_B, lower]));
      expect(command.nodes.map((n) => [n.id, n.strokeIds])).toEqual([
        ['n1', ['s1']],
        ['n2', ['s2', 's4']],
      ]);
      expect(command.connections.map((c) => [c.from, c.to, c.direction, c.strokeIds])).toEqual([
        ['n1', 'n2', 'directed', ['s3']],
      ]);
      expect(command.conversion.strokeIds).toEqual(['s1', 's2', 's3', 's4']);
    });

    it('does not take a side of a shape for the arrowhead of a line that ends at it', () => {
      // A small square made of four 40 px sides, and a line that stops 3 px short of the
      // middle of its left side.
      const small = box(400, 120, 40, 40);
      const first = convert(drawn([rectangle(A)]));
      const line = pts([225, 140], [397, 140]);
      const { command } = convert(drawn([...sides(small), line], first.state));
      expect(command).toEqual({
        kind: 'convert',
        conversion: {
          id: 'c2',
          strokeIds: ['s2', 's3', 's4', 's5', 's6'],
          nodeIds: ['n2'],
          connectionIds: ['e1'],
        },
        nodes: [
          {
            id: 'n2',
            shape: 'rectangle',
            bounds: small,
            label: null,
            strokeIds: ['s2', 's3', 's4', 's5'],
          },
        ],
        connections: [
          {
            id: 'e1',
            from: 'n1',
            to: 'n2',
            direction: 'undirected',
            label: null,
            path: [
              { x: 225, y: 140 },
              { x: 397, y: 140 },
            ],
            strokeIds: ['s6'],
          },
        ],
      });
    });
  });

  describe('connections (FR-012, FR-013)', () => {
    it('attaches a line to nodes recognized in the same pass', () => {
      const { command } = convert(drawn([A_TO_B, rectangle(A), rectangle(B)]));
      expect(command.connections).toEqual([
        {
          id: 'e1',
          from: 'n1',
          to: 'n2',
          direction: 'undirected',
          label: null,
          path: A_TO_B_PATH,
          strokeIds: ['s1'],
        },
      ]);
    });

    it('attaches a line to nodes converted earlier', () => {
      const first = convert(drawn([rectangle(A), rectangle(B)]));
      const { command } = convert(drawn([ARROW_A_TO_B], first.state));
      expect(command.nodes).toEqual([]);
      expect(command.connections.map((c) => [c.id, c.from, c.to, c.direction])).toEqual([
        ['e1', 'n1', 'n2', 'directed'],
      ]);
    });

    it('attaches a line to one node converted earlier and one from the same pass', () => {
      const first = convert(drawn([rectangle(A)]));
      const { command } = convert(drawn([ARROW_A_TO_B, rectangle(B)], first.state));
      expect(command.nodes.map((n) => n.id)).toEqual(['n2']);
      expect(command.connections.map((c) => [c.id, c.from, c.to, c.direction])).toEqual([
        ['e1', 'n1', 'n2', 'directed'],
      ]);
      expect(command.conversion).toEqual({
        id: 'c2',
        strokeIds: ['s2', 's3'],
        nodeIds: ['n2'],
        connectionIds: ['e1'],
      });
    });

    it('points a connection at the node where a line with a head at its start began', () => {
      const backwards = pts([237, 132], [225, 140], [237, 148], [225, 140], [395, 140]);
      const { command } = convert(drawn([rectangle(A), rectangle(B), backwards]));
      expect(command.connections).toEqual([
        {
          id: 'e1',
          from: 'n2',
          to: 'n1',
          direction: 'directed',
          label: null,
          path: [
            { x: 395, y: 140 },
            { x: 225, y: 140 },
          ],
          strokeIds: ['s3'],
        },
      ]);
    });

    it('includes arrowheads drawn as their own strokes', () => {
      const headAtA = pts([237, 132], [225, 140], [237, 148]);
      const { command } = convert(drawn([rectangle(A), HEAD_AT_B, rectangle(B), A_TO_B, headAtA]));
      expect(command.connections).toEqual([
        {
          id: 'e1',
          from: 'n1',
          to: 'n2',
          direction: 'bidirectional',
          label: null,
          path: A_TO_B_PATH,
          strokeIds: ['s4', 's2', 's5'],
        },
      ]);
      expect(command.conversion.strokeIds).toEqual(['s1', 's2', 's3', 's4', 's5']);
    });

    it('numbers connections in the order their lines were drawn', () => {
      const { command } = convert(
        drawn([B_TO_C, rectangle(A), rectangle(B), rectangle(C), A_TO_B]),
      );
      expect(command.connections.map((c) => [c.id, c.from, c.to, c.strokeIds])).toEqual([
        ['e1', 'n2', 'n3', ['s1']],
        ['e2', 'n1', 'n2', ['s5']],
      ]);
    });

    it('leaves a line with a loose end in the sketch until a shape is drawn there', () => {
      const first = convert(drawn([rectangle(A), A_TO_B]));
      expect(first.command.conversion).toEqual({
        id: 'c1',
        strokeIds: ['s1'],
        nodeIds: ['n1'],
        connectionIds: [],
      });
      expect(first.command.connections).toEqual([]);

      const second = convert(drawn([rectangle(B)], first.state));
      expect(second.command).toEqual({
        kind: 'convert',
        conversion: { id: 'c2', strokeIds: ['s2', 's3'], nodeIds: ['n2'], connectionIds: ['e1'] },
        nodes: [{ id: 'n2', shape: 'rectangle', bounds: B, label: null, strokeIds: ['s3'] }],
        connections: [
          {
            id: 'e1',
            from: 'n1',
            to: 'n2',
            direction: 'undirected',
            label: null,
            path: A_TO_B_PATH,
            strokeIds: ['s2'],
          },
        ],
      });
    });

    it('does not convert a line from a node back to itself (FR-015)', () => {
      const first = convert(drawn([rectangle(A)]));
      const loop = pts([215, 120], [300, 120], [300, 250], [160, 250], [160, 185]);
      expect(recognize(drawn([loop], first.state).document)).toBeNull();
      // Nor in the same pass as its node.
      const together = convert(drawn([rectangle(A), loop]));
      expect(together.command.conversion).toEqual({
        id: 'c1',
        strokeIds: ['s1'],
        nodeIds: ['n1'],
        connectionIds: [],
      });
    });

    it('leaves an arrowhead added after its line was converted in the sketch', () => {
      const first = convert(drawn([rectangle(A), rectangle(B), A_TO_B]));
      expect(first.command.connections.map((c) => c.direction)).toEqual(['undirected']);
      expect(recognize(drawn([HEAD_AT_B], first.state).document)).toBeNull();
    });

    it('does not take a closed stroke for an arrowhead', () => {
      // A little triangle drawn closed at the end of the line: only open strokes are heads
      // (research R4), and it is too small to be a shape.
      const triangle = pts([383, 132], [395, 140], [383, 148], [383, 132]);
      const { command } = convert(drawn([rectangle(A), rectangle(B), A_TO_B, triangle]));
      expect(command.connections.map((c) => [c.direction, c.strokeIds])).toEqual([
        ['undirected', ['s3']],
      ]);
      expect(command.conversion.strokeIds).toEqual(['s1', 's2', 's3']);
    });

    it('does not take a closed loop for a line, even when its ends rest on two nodes', () => {
      const left = box(100, 100, 60, 40);
      const right = box(180, 100, 60, 40);
      const first = convert(drawn([rectangle(left), rectangle(right)]));
      // From the middle of one node, all the way around both, to the middle of the other.
      const loop = along([
        { x: 130, y: 120 },
        { x: 130, y: 40 },
        { x: 480, y: 40 },
        { x: 480, y: 300 },
        { x: 40, y: 300 },
        { x: 40, y: 70 },
        { x: 210, y: 70 },
        { x: 210, y: 120 },
      ]);
      expect(recognize(drawn([loop], first.state).document)).toBeNull();
    });
  });

  describe('two lines between the same two nodes', () => {
    // 30 px apart and 270 px long, so their ends are near enough to be joined into an
    // outline, and that outline would pass for a long thin rectangle.
    const farB = box(500, 100, 120, 80);
    const upper = pts([225, 125], [495, 125]);
    const lower = pts([495, 155], [225, 155]);
    const expected = [
      {
        id: 'e1',
        from: 'n1',
        to: 'n2',
        direction: 'undirected',
        label: null,
        path: [
          { x: 225, y: 125 },
          { x: 495, y: 125 },
        ],
        strokeIds: ['s3'],
      },
      {
        id: 'e2',
        from: 'n2',
        to: 'n1',
        direction: 'undirected',
        label: null,
        path: [
          { x: 495, y: 155 },
          { x: 225, y: 155 },
        ],
        strokeIds: ['s4'],
      },
    ];

    it('would be a rectangle if there were no nodes at their ends', () => {
      const { command } = convert(drawn([upper, lower]));
      expect(command.nodes).toEqual([
        {
          id: 'n1',
          shape: 'rectangle',
          bounds: box(225, 125, 270, 30),
          label: null,
          strokeIds: ['s1', 's2'],
        },
      ]);
    });

    it('become two connections between nodes converted earlier, never a shape', () => {
      const first = convert(drawn([rectangle(A), rectangle(farB)]));
      const { command } = convert(drawn([upper, lower], first.state));
      expect(command).toEqual({
        kind: 'convert',
        conversion: { id: 'c2', strokeIds: ['s3', 's4'], nodeIds: [], connectionIds: ['e1', 'e2'] },
        nodes: [],
        connections: expected,
      });
    });

    it('become two connections between nodes of the same pass, never a shape', () => {
      const { command } = convert(drawn([rectangle(A), rectangle(farB), upper, lower]));
      expect(command.nodes.map((n) => [n.id, n.bounds])).toEqual([
        ['n1', A],
        ['n2', farB],
      ]);
      expect(command.connections).toEqual(expected);
    });

    it('become two connections between one earlier node and one of the same pass', () => {
      const first = convert(drawn([rectangle(A)]));
      const { command } = convert(drawn([upper, rectangle(farB), lower], first.state));
      expect(command.nodes.map((n) => [n.id, n.bounds, n.strokeIds])).toEqual([
        ['n2', farB, ['s3']],
      ]);
      expect(command.connections.map((c) => [c.id, c.from, c.to, c.strokeIds])).toEqual([
        ['e1', 'n1', 'n2', ['s2']],
        ['e2', 'n2', 'n1', ['s4']],
      ]);
    });
  });

  describe('a shape drawn around other shapes (FR-015)', () => {
    const frame = box(60, 60, 500, 300);

    it('is not converted when it is drawn around a node converted earlier', () => {
      const first = convert(drawn([rectangle(A)]));
      expect(recognize(drawn([rectangle(frame)], first.state).document)).toBeNull();
    });

    it('is not converted when it is drawn around a shape of the same pass, which is', () => {
      const frameFirst = convert(drawn([rectangle(frame), rectangle(A)]));
      expect(frameFirst.command).toEqual({
        kind: 'convert',
        conversion: { id: 'c1', strokeIds: ['s2'], nodeIds: ['n1'], connectionIds: [] },
        nodes: [{ id: 'n1', shape: 'rectangle', bounds: A, label: null, strokeIds: ['s2'] }],
        connections: [],
      });
      const frameLast = convert(drawn([rectangle(A), rectangle(frame)]));
      expect(frameLast.command.nodes).toEqual([
        { id: 'n1', shape: 'rectangle', bounds: A, label: null, strokeIds: ['s1'] },
      ]);
    });

    describe('with the shape inside at its middle', () => {
      // The inner shape covers the frame's middle too; it is still the one that is converted.
      const outer = box(60, 60, 300, 200);
      const inner = box(150, 120, 120, 80);

      it('converts only the inner shape, whichever was drawn first', () => {
        for (const strokes of [
          [rectangle(outer), rectangle(inner)],
          [rectangle(inner), rectangle(outer)],
        ]) {
          const { command } = convert(drawn(strokes));
          expect(command.nodes.map((n) => [n.shape, n.bounds])).toEqual([['rectangle', inner]]);
        }
      });

      it('is not converted when it is drawn around a node converted earlier', () => {
        const first = convert(drawn([rectangle(inner)]));
        expect(recognize(drawn([rectangle(outer)], first.state).document)).toBeNull();
      });

      it('lets a shape be drawn inside a node converted earlier', () => {
        const first = convert(drawn([rectangle(outer)]));
        const { command } = convert(drawn([ellipse(inner)], first.state));
        expect(command.nodes.map((n) => [n.id, n.shape, n.bounds])).toEqual([
          ['n2', 'circle', inner],
        ]);
      });
    });

    it('converts neither of two shapes drawn one on top of the other', () => {
      expect(recognize(drawn([rectangle(A), ellipse(A)]).document)).toBeNull();
      const first = convert(drawn([rectangle(A)]));
      expect(recognize(drawn([ellipse(A)], first.state).document)).toBeNull();
    });

    it('is not converted when it is made of several strokes', () => {
      const first = convert(drawn([rectangle(A)]));
      expect(recognize(drawn(sides(frame), first.state).document)).toBeNull();
      const together = convert(drawn([...halves(frame), ellipse(A)]));
      expect(together.command.nodes).toEqual([
        { id: 'n1', shape: 'circle', bounds: A, label: null, strokeIds: ['s3'] },
      ]);
    });

    it('leaves the shapes inside it, and the line between them, to be converted', () => {
      const { command } = convert(
        drawn([rectangle(A), rectangle(frame), diamond(B), ARROW_A_TO_B]),
      );
      expect(command.nodes).toEqual([
        { id: 'n1', shape: 'rectangle', bounds: A, label: null, strokeIds: ['s1'] },
        { id: 'n2', shape: 'diamond', bounds: B, label: null, strokeIds: ['s3'] },
      ]);
      expect(command.connections.map((c) => [c.from, c.to, c.direction, c.strokeIds])).toEqual([
        ['n1', 'n2', 'directed', ['s4']],
      ]);
      expect(command.conversion.strokeIds).toEqual(['s1', 's3', 's4']);
    });

    it('is converted when it only overlaps a node without reaching its middle', () => {
      // A's middle is (160, 140); this box starts just beyond it.
      const overlapping = box(170, 150, 200, 120);
      const first = convert(drawn([rectangle(A)]));
      const { command } = convert(drawn([rectangle(overlapping)], first.state));
      expect(command.nodes).toEqual([
        { id: 'n2', shape: 'rectangle', bounds: overlapping, label: null, strokeIds: ['s2'] },
      ]);
      // And the same within one pass.
      const together = convert(drawn([rectangle(A), rectangle(overlapping)]));
      expect(together.command.nodes.map((n) => [n.id, n.bounds])).toEqual([
        ['n1', A],
        ['n2', overlapping],
      ]);
    });

    it('is not converted when its edge passes exactly through the middle of a node', () => {
      const touching = box(160, 140, 200, 120);
      const first = convert(drawn([rectangle(A)]));
      expect(recognize(drawn([rectangle(touching)], first.state).document)).toBeNull();
      const together = convert(drawn([rectangle(A), rectangle(touching)]));
      expect(together.command.nodes.map((n) => [n.id, n.bounds])).toEqual([['n1', A]]);
    });
  });

  describe('strokes returned to the sketch by undoing a conversion (FR-034)', () => {
    it('stay a sketch when more is drawn and converted', () => {
      const converted = convert(drawn([rectangle(A)]));
      const undone = unwrap(undo(converted.state));
      expect(undone.document.nodes).toEqual([]);
      expect(undone.document.strokes[0]!.held).toBe(true);
      expect(recognize(undone.document)).toBeNull();

      const more = drawn([ellipse(B), A_TO_B], undone);
      const { command, state } = convert(more);
      expect(command).toEqual({
        kind: 'convert',
        conversion: { id: 'c1', strokeIds: ['s2'], nodeIds: ['n1'], connectionIds: [] },
        nodes: [{ id: 'n1', shape: 'circle', bounds: B, label: null, strokeIds: ['s2'] }],
        connections: [],
      });
      expect(state.document.strokes.map((s) => [s.id, s.held])).toEqual([
        ['s1', true],
        ['s2', false],
        ['s3', false],
      ]);
      expect(recognize(state.document)).toBeNull();
    });

    it('are not used to finish a shape either', () => {
      const [upper, lower] = halves(A);
      const converted = convert(drawn([upper, lower]));
      const undone = unwrap(undo(converted.state));
      expect(undone.document.strokes.map((s) => s.held)).toEqual([true, true]);
      // The lower half drawn again would close the held upper half.
      expect(recognize(drawn([lower], undone).document)).toBeNull();
    });

    it('do not stop a new shape being recognized in the same place', () => {
      const converted = convert(drawn([rectangle(A)]));
      const undone = unwrap(undo(converted.state));
      const { command } = convert(drawn([diamond(A)], undone));
      expect(command.nodes).toEqual([
        { id: 'n1', shape: 'diamond', bounds: A, label: null, strokeIds: ['s2'] },
      ]);
    });
  });

  describe('a simulated hand-drawn diagram', () => {
    const scene = {
      name: 'three-in-a-row',
      description: 'A rectangle, a diamond and a circle joined by arrows, over two pauses.',
      passes: [
        [
          shape('a', 'rectangle', 60, 100, 140, 70),
          shape('b', 'diamond', 300, 90, 130, 90, { strokes: 4 }),
          link('a', 'b', 'directed'),
        ],
        [
          shape('c', 'circle', 320, 280, 90, 90),
          link('b', 'c', 'undirected'),
          link('a', 'c', 'bidirectional', { hand: { head: 'separate' as const } }),
        ],
      ],
    };

    it.each([1, 2, 3])('is converted as drawn with seed %i', (seed) => {
      const built = buildScene(scene, seed);
      let state = emptyState();
      const commands: ConvertCommand[] = [];
      for (const pass of built.passes) {
        const converted = convert(drawn(pass, state));
        state = converted.state;
        commands.push(converted.command);
      }
      expect(state.document.nodes.map((n) => [n.id, n.shape, n.strokeIds])).toEqual([
        ['n1', 'rectangle', ['s1']],
        ['n2', 'diamond', ['s2', 's3', 's4', 's5']],
        ['n3', 'circle', ['s7']],
      ]);
      expect(
        state.document.connections.map((c) => [c.id, c.from, c.to, c.direction, c.strokeIds]),
      ).toEqual([
        ['e1', 'n1', 'n2', 'directed', ['s6']],
        ['e2', 'n2', 'n3', 'undirected', ['s8']],
        ['e3', 'n1', 'n3', 'bidirectional', ['s9', 's10', 's11']],
      ]);
      expect(commands.map((c) => c.conversion)).toEqual([
        {
          id: 'c1',
          strokeIds: ['s1', 's2', 's3', 's4', 's5', 's6'],
          nodeIds: ['n1', 'n2'],
          connectionIds: ['e1'],
        },
        {
          id: 'c2',
          strokeIds: ['s7', 's8', 's9', 's10', 's11'],
          nodeIds: ['n3'],
          connectionIds: ['e2', 'e3'],
        },
      ]);
      expect(recognize(state.document)).toBeNull();
    });
  });
});
