import { describe, expect, it } from 'vitest';
import { boundsOf, center, type Bounds, type Vec } from '../../../src/core/geometry';
import {
  applyCommand,
  emptyDocument,
  emptyState,
  perform,
  redo,
  revertCommand,
  undo,
  validateDocument,
  type ConvertCommand,
  type EditState,
  type Point,
} from '../../../src/core/model';
import { generateMermaid } from '../../../src/core/mermaid';
import { recognize } from '../../../src/core/recognition/recognize';
import { box, drawn, pts, timed, unwrap } from '../../support/builders';
import { buildScene, link, shape } from '../../support/scene';
import { flatHexagon, regularPolygon, roundedOutline, turnedAbout } from '../../support/figures';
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
        conversion: {
          id: 'c1',
          strokeIds: ['s1'],
          nodeIds: ['n1'],
          connectionIds: [],
          amendedConnectionIds: [],
        },
        nodes: [{ id: 'n1', shape: 'rectangle', bounds: A, label: null, strokeIds: ['s1'] }],
        connections: [],
        amendments: [],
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
          amendedConnectionIds: [],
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
        amendments: [],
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
        conversion: {
          id: 'c2',
          strokeIds: ['s3'],
          nodeIds: [],
          connectionIds: ['e1'],
          amendedConnectionIds: [],
        },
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
        amendments: [],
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
        conversion: {
          id: 'c2',
          strokeIds: ['s4', 's5'],
          nodeIds: ['n3'],
          connectionIds: ['e2'],
          amendedConnectionIds: [],
        },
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
        amendments: [],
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
        amendedConnectionIds: [],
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
          amendedConnectionIds: [],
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
        amendments: [],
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
        amendedConnectionIds: [],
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
          amendedConnectionIds: [],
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
        amendments: [],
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
          amendedConnectionIds: [],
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
        amendments: [],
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
        amendedConnectionIds: [],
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
        amendedConnectionIds: [],
      });
      expect(first.command.connections).toEqual([]);

      const second = convert(drawn([rectangle(B)], first.state));
      expect(second.command).toEqual({
        kind: 'convert',
        conversion: {
          id: 'c2',
          strokeIds: ['s2', 's3'],
          nodeIds: ['n2'],
          connectionIds: ['e1'],
          amendedConnectionIds: [],
        },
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
        amendments: [],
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
        amendedConnectionIds: [],
      });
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
        conversion: {
          id: 'c2',
          strokeIds: ['s3', 's4'],
          nodeIds: [],
          connectionIds: ['e1', 'e2'],
          amendedConnectionIds: [],
        },
        nodes: [],
        connections: expected,
        amendments: [],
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
        conversion: {
          id: 'c1',
          strokeIds: ['s2'],
          nodeIds: ['n1'],
          connectionIds: [],
          amendedConnectionIds: [],
        },
        nodes: [{ id: 'n1', shape: 'rectangle', bounds: A, label: null, strokeIds: ['s2'] }],
        connections: [],
        amendments: [],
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
        conversion: {
          id: 'c1',
          strokeIds: ['s2'],
          nodeIds: ['n1'],
          connectionIds: [],
          amendedConnectionIds: [],
        },
        nodes: [{ id: 'n1', shape: 'circle', bounds: B, label: null, strokeIds: ['s2'] }],
        connections: [],
        amendments: [],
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
          amendedConnectionIds: [],
        },
        {
          id: 'c2',
          strokeIds: ['s7', 's8', 's9', 's10', 's11'],
          nodeIds: ['n3'],
          connectionIds: ['e2', 'e3'],
          amendedConnectionIds: [],
        },
      ]);
      expect(recognize(state.document)).toBeNull();
    });
  });
});

// specs/002-recognition-gaps, User Story 1: an arrowhead drawn on a line that was already
// converted joins that connection (FR-050 to FR-056).
describe('recognize: an arrowhead drawn on a connection that exists already', () => {
  /** An arrowhead at the A end of the line from A to B, as its own stroke. */
  const HEAD_AT_A = pts([237, 132], [225, 140], [237, 148]);
  const REVERSED_PATH = [...A_TO_B_PATH].reverse();

  /** A and B (s1, s2) joined by the given line (s3), converted. */
  function linked(line: Point[] = A_TO_B): EditState {
    return convert(drawn([rectangle(A), rectangle(B), line])).state;
  }

  function mermaidOf(state: EditState): string[] {
    return generateMermaid(state.document)!.split('\n').slice(1);
  }

  it('makes a plain line directed toward the end with the arrowhead (FR-051)', () => {
    const before = linked();
    expect(mermaidOf(before).at(-1)).toBe('    n1 --- n2');
    const { state, command } = convert(drawn([HEAD_AT_B], before));
    const was = before.document.connections[0]!;
    expect(command).toEqual({
      kind: 'convert',
      conversion: {
        id: 'c2',
        strokeIds: ['s4'],
        nodeIds: [],
        connectionIds: [],
        amendedConnectionIds: ['e1'],
      },
      nodes: [],
      connections: [],
      amendments: [
        { before: was, after: { ...was, direction: 'directed', strokeIds: ['s3', 's4'] } },
      ],
    });
    expect(mermaidOf(state)).toEqual(['    n1["Node 1"]', '    n2["Node 2"]', '    n1 --> n2']);
  });

  it('turns a plain line round when the arrowhead is at the end it was started from', () => {
    const before = linked();
    const { state, command } = convert(drawn([HEAD_AT_A], before));
    expect(command.amendments[0]!.after).toEqual({
      id: 'e1',
      from: 'n2',
      to: 'n1',
      direction: 'directed',
      label: null,
      path: REVERSED_PATH,
      strokeIds: ['s3', 's4'],
    });
    expect(mermaidOf(state).at(-1)).toBe('    n2 --> n1');
  });

  it('makes a plain line two-way with an arrowhead at each end in one pass', () => {
    const { state, command } = convert(drawn([HEAD_AT_A, HEAD_AT_B], linked()));
    expect(command.amendments).toHaveLength(1);
    expect(command.amendments[0]!.after).toMatchObject({
      from: 'n1',
      to: 'n2',
      direction: 'bidirectional',
      path: A_TO_B_PATH,
      strokeIds: ['s3', 's4', 's5'],
    });
    expect(command.conversion.strokeIds).toEqual(['s4', 's5']);
    expect(mermaidOf(state).at(-1)).toBe('    n1 <--> n2');
  });

  it('makes an arrow two-way with an arrowhead at its other end', () => {
    const before = linked(ARROW_A_TO_B);
    expect(mermaidOf(before).at(-1)).toBe('    n1 --> n2');
    const { state, command } = convert(drawn([HEAD_AT_A], before));
    expect(command.amendments[0]!.after).toMatchObject({
      from: 'n1',
      to: 'n2',
      direction: 'bidirectional',
      path: A_TO_B_PATH,
    });
    expect(mermaidOf(state).at(-1)).toBe('    n1 <--> n2');
  });

  it('makes an arrow that was drawn backwards two-way without turning it round', () => {
    // The line runs from A to B with its head at A, so the connection goes from n2 to n1.
    const before = convert(drawn([rectangle(A), rectangle(B), A_TO_B, HEAD_AT_A])).state;
    expect(mermaidOf(before).at(-1)).toBe('    n2 --> n1');
    const { state, command } = convert(drawn([HEAD_AT_B], before));
    expect(command.amendments[0]!.after).toMatchObject({
      from: 'n2',
      to: 'n1',
      direction: 'bidirectional',
      path: REVERSED_PATH,
      strokeIds: ['s3', 's4', 's5'],
    });
    expect(mermaidOf(state).at(-1)).toBe('    n2 <--> n1');
  });

  it('keeps the label of the connection (FR-052)', () => {
    const labelled = unwrap(
      perform(linked(ARROW_A_TO_B), {
        kind: 'setLabel',
        elementId: 'e1',
        before: null,
        after: 'yes',
      }),
    );
    expect(mermaidOf(labelled).at(-1)).toBe('    n1 -->|"yes"| n2');
    const { state, command } = convert(drawn([HEAD_AT_A], labelled));
    expect(command.amendments[0]!.before.label).toBe('yes');
    expect(command.amendments[0]!.after.label).toBe('yes');
    expect(mermaidOf(state).at(-1)).toBe('    n1 <-->|"yes"| n2');
  });

  it('adds a late second barb to an arrow without changing its direction', () => {
    const upper = pts([395, 140], [383, 132]);
    const lower = pts([395, 140], [383, 148]);
    const before = convert(drawn([rectangle(A), rectangle(B), A_TO_B, upper])).state;
    expect(before.document.connections[0]!.direction).toBe('directed');
    const { state, command } = convert(drawn([lower], before));
    expect(command.amendments[0]!.after).toEqual({
      ...before.document.connections[0]!,
      strokeIds: ['s3', 's4', 's5'],
    });
    expect(mermaidOf(state)).toEqual(mermaidOf(before));
    expect(state.document.strokes.every((stroke) => !stroke.held)).toBe(true);
  });

  it('adds another barb to a two-way arrow, which stays two-way', () => {
    const before = convert(drawn([HEAD_AT_A, HEAD_AT_B], linked())).state;
    const { command } = convert(drawn([pts([395, 140], [381, 140])], before));
    expect(command.amendments[0]!.after).toMatchObject({
      direction: 'bidirectional',
      from: 'n1',
      to: 'n2',
      strokeIds: ['s3', 's4', 's5', 's6'],
    });
  });

  it('keeps the connection at its place among the connections, with its id (FR-052)', () => {
    // e1 from A to B, e2 from B to C, e3 from A to C; then a head on e2.
    const A_TO_C = pts([160, 185], [395, 340]);
    const before = convert(
      drawn([rectangle(A), rectangle(B), rectangle(C), A_TO_B, B_TO_C, A_TO_C]),
    ).state;
    expect(before.document.connections.map((link) => link.id)).toEqual(['e1', 'e2', 'e3']);
    const headAtC = pts([452, 283], [460, 295], [468, 283]);
    const { state, command } = convert(drawn([headAtC], before));
    expect(command.conversion.amendedConnectionIds).toEqual(['e2']);
    expect(state.document.connections.map((link) => [link.id, link.direction])).toEqual([
      ['e1', 'undirected'],
      ['e2', 'directed'],
      ['e3', 'undirected'],
    ]);
    expect(mermaidOf(state).slice(3)).toEqual(['    n1 --- n2', '    n2 --> n3', '    n1 --- n3']);
    expect(state.document.nextIds).toEqual({
      ...before.document.nextIds,
      stroke: 8,
      conversion: 3,
    });
  });

  it('lists amended connections in the order of the document, whatever the drawing order', () => {
    const before = convert(drawn([rectangle(A), rectangle(B), rectangle(C), A_TO_B, B_TO_C])).state;
    const headAtC = pts([452, 283], [460, 295], [468, 283]);
    const { command } = convert(drawn([headAtC, HEAD_AT_B], before));
    expect(command.conversion.amendedConnectionIds).toEqual(['e1', 'e2']);
    expect(command.amendments.map((amendment) => amendment.after.strokeIds)).toEqual([
      ['s4', 's7'],
      ['s5', 's6'],
    ]);
    expect(command.conversion.strokeIds).toEqual(['s6', 's7']);
  });

  it('creates elements and amends a connection in one command (FR-054)', () => {
    // In one pause: a third shape, a line to it, and a head on the line that exists.
    const before = linked();
    const { state, command } = convert(drawn([HEAD_AT_B, rectangle(C), B_TO_C], before));
    expect(command.nodes.map((node) => node.id)).toEqual(['n3']);
    expect(command.connections.map((link) => [link.id, link.from, link.to])).toEqual([
      ['e2', 'n2', 'n3'],
    ]);
    expect(command.amendments.map((amendment) => amendment.after.direction)).toEqual(['directed']);
    expect(command.conversion).toEqual({
      id: 'c2',
      strokeIds: ['s4', 's5', 's6'],
      nodeIds: ['n3'],
      connectionIds: ['e2'],
      amendedConnectionIds: ['e1'],
    });
    expect(mermaidOf(state).slice(3)).toEqual(['    n1 --> n2', '    n2 --- n3']);
    // One undo takes all of it back.
    const undone = unwrap(undo(state));
    expect(undone.document.nodes).toEqual(before.document.nodes);
    expect(undone.document.connections).toEqual(before.document.connections);
    expect(undone.document.strokes.filter((s) => s.held).map((s) => s.id)).toEqual([
      's4',
      's5',
      's6',
    ]);
  });

  it('gives a new arrow its own head and the earlier connection its own, in one pass', () => {
    const before = convert(drawn([rectangle(A), rectangle(B), rectangle(C), A_TO_B])).state;
    const headAtC = pts([452, 283], [460, 295], [468, 283]);
    const { command } = convert(drawn([B_TO_C, headAtC, HEAD_AT_B], before));
    expect(command.connections.map((link) => [link.direction, link.strokeIds])).toEqual([
      ['directed', ['s5', 's6']],
    ]);
    expect(command.amendments.map((amendment) => amendment.after.strokeIds)).toEqual([
      ['s4', 's7'],
    ]);
  });

  it('is a conversion of its own when the arrowhead is all there is (FR-055)', () => {
    const before = linked();
    const command = recognize(drawn([HEAD_AT_B], before).document);
    expect(command).not.toBeNull();
    expect(command!.nodes).toEqual([]);
    expect(command!.connections).toEqual([]);
    expect(command!.amendments).toHaveLength(1);
  });

  it('is undone in one step to the line as it was, with the arrowhead back as held ink (FR-054)', () => {
    const before = linked();
    const withHead = drawn([HEAD_AT_A], before);
    const { state } = convert(withHead);
    const undone = unwrap(undo(state));
    expect(undone.document.connections).toEqual(before.document.connections);
    expect(undone.document.strokes.at(-1)).toEqual({
      ...withHead.document.strokes.at(-1)!,
      held: true,
    });
    // The arrowhead is held, so the next pass leaves it alone (001 FR-034).
    expect(recognize(undone.document)).toBeNull();
    // Redo restores the amended connection exactly, without recognition.
    expect(unwrap(redo(undone)).document).toEqual(state.document);
  });

  it('leaves a held arrowhead alone when a new one is drawn on the same end', () => {
    const undone = unwrap(undo(convert(drawn([HEAD_AT_B], linked())).state));
    const { command } = convert(drawn([HEAD_AT_B], undone));
    expect(command.conversion.strokeIds).toEqual(['s5']);
    expect(command.amendments[0]!.after.strokeIds).toEqual(['s3', 's5']);
  });

  it.each<[string, Point[]]>([
    ['is longer than half the line', pts([325, 80], [395, 140], [325, 200])],
    ['is far from both ends', pts([300, 132], [312, 140], [300, 148])],
    ['does not come within reach of the end', pts([380, 130], [380, 150])],
  ])('leaves a stroke as ink that %s (FR-056)', (_name, points) => {
    const before = linked();
    expect(recognize(drawn([points], before).document)).toBeNull();
  });

  it('does not take a closed stroke for a late arrowhead either', () => {
    const closedHead = pts([383, 132], [395, 140], [383, 148], [383, 132]);
    expect(recognize(drawn([closedHead], linked()).document)).toBeNull();
  });

  it('is the same every time for the same document (FR-075)', () => {
    const state = drawn([HEAD_AT_B, rectangle(C), B_TO_C, HEAD_AT_A], linked());
    const first = recognize(state.document);
    expect(first).not.toBeNull();
    expect(recognize(state.document)).toEqual(first);
    expect(recognize(structuredClone(state.document))).toEqual(first);
  });
});

// specs/002-recognition-gaps, User Story 2.
describe('recognize: hexagons and other polygons', () => {
  const HEXAGON = flatHexagon(100, 100, 140, 70);
  const closedPath = (path: readonly Vec[]): Point[] => along([...path, path[0]!]);

  function mermaidOf(state: EditState): string[] {
    return generateMermaid(state.document)!.split('\n').slice(1);
  }

  it('makes a hexagon node of a hexagon drawn in one stroke (FR-057)', () => {
    const { state, command } = convert(drawn([closedPath(HEXAGON)]));
    expect(command.nodes).toEqual([
      {
        id: 'n1',
        shape: 'hexagon',
        bounds: box(100, 100, 140, 70),
        label: null,
        strokeIds: ['s1'],
      },
    ]);
    expect(command.conversion.strokeIds).toEqual(['s1']);
    expect(mermaidOf(state)).toEqual(['    n1{{"Node 1"}}']);
  });

  it('makes one hexagon node of a hexagon drawn in three strokes (FR-058)', () => {
    const [a, b, c, d, e, f] = HEXAGON as [Vec, Vec, Vec, Vec, Vec, Vec];
    const strokes = [along([a, b, c]), along([c, d, e]), along([e, f, a])];
    const { state, command } = convert(drawn(strokes));
    expect(command.nodes).toHaveLength(1);
    expect(command.nodes[0]).toMatchObject({
      shape: 'hexagon',
      bounds: box(100, 100, 140, 70),
      strokeIds: ['s1', 's2', 's3'],
    });
    expect(command.conversion.strokeIds).toEqual(['s1', 's2', 's3']);
    expect(state.document.nodes).toHaveLength(1);
  });

  it('leaves the strokes of a hexagon as ink until the last one is drawn', () => {
    const [a, b, c, d, e, f] = HEXAGON as [Vec, Vec, Vec, Vec, Vec, Vec];
    const unfinished = drawn([along([a, b, c]), along([c, d, e])]);
    expect(recognize(unfinished.document)).toBeNull();
    const { state } = convert(drawn([along([e, f, a])], unfinished));
    expect(state.document.nodes.map((node) => node.shape)).toEqual(['hexagon']);
  });

  it('makes a hexagon node of a long hexagon at any angle, in its own length and width', () => {
    const turned = turnedAbout(HEXAGON, { x: 170, y: 135 }, 40);
    const { command } = convert(drawn([closedPath(turned)]));
    expect(command.nodes).toHaveLength(1);
    const made = command.nodes[0]!;
    expect(made.shape).toBe('hexagon');
    // 140 by 70 about (170, 135), as it was before it was turned (research R14).
    expect(Math.abs(made.bounds.x - 100)).toBeLessThan(0.5);
    expect(Math.abs(made.bounds.y - 100)).toBeLessThan(0.5);
    expect(Math.abs(made.bounds.width - 140)).toBeLessThan(0.5);
    expect(Math.abs(made.bounds.height - 70)).toBeLessThan(0.5);
  });

  it('makes a hexagon node of an even hexagon at any angle, in the box it was drawn in (FR-059)', () => {
    const turned = regularPolygon(6, { phase: 40 });
    const { command } = convert(drawn([closedPath(turned)]));
    expect(command.nodes).toHaveLength(1);
    const made = command.nodes[0]!;
    expect(made.shape).toBe('hexagon');
    const xs = turned.map((corner) => corner.x);
    const ys = turned.map((corner) => corner.y);
    expect(made.bounds.x).toBeCloseTo(Math.min(...xs), 6);
    expect(made.bounds.y).toBeCloseTo(Math.min(...ys), 6);
    expect(made.bounds.width).toBeCloseTo(Math.max(...xs) - Math.min(...xs), 6);
    expect(made.bounds.height).toBeCloseTo(Math.max(...ys) - Math.min(...ys), 6);
  });

  it('attaches a line to a hexagon as to any other node (FR-060)', () => {
    // The hexagon's point is at (240, 135); the line runs from just right of it to B.
    const arrow = pts([245, 137], [395, 140], [383, 132], [395, 140], [383, 148]);
    const { state, command } = convert(drawn([closedPath(HEXAGON), rectangle(B), arrow]));
    expect(command.nodes.map((node) => node.shape)).toEqual(['hexagon', 'rectangle']);
    expect(command.connections).toHaveLength(1);
    expect(command.connections[0]).toMatchObject({ from: 'n1', to: 'n2', direction: 'directed' });
    expect(mermaidOf(state)).toEqual(['    n1{{"Node 1"}}', '    n2["Node 2"]', '    n1 --> n2']);
  });

  it('attaches a line drawn later to a hexagon that is a node already', () => {
    const nodes = convert(drawn([closedPath(HEXAGON), rectangle(B)])).state;
    const { command } = convert(drawn([pts([245, 137], [395, 140])], nodes));
    expect(command.nodes).toEqual([]);
    expect(command.connections[0]).toMatchObject({ from: 'n1', to: 'n2', direction: 'undirected' });
  });

  it.each([
    ['pentagon', 5],
    ['heptagon', 7],
    ['octagon', 8],
  ])('leaves a %s as ink (FR-061)', (_name, sides) => {
    const state = drawn([closedPath(regularPolygon(sides))]);
    expect(recognize(state.document)).toBeNull();
  });

  it('leaves a triangle and a star as ink, as the first version did', () => {
    const star = Array.from({ length: 10 }, (_, i) => {
      const radius = i % 2 === 0 ? 70 : 28;
      const angle = -Math.PI / 2 + (Math.PI * i) / 5;
      return { x: 200 + radius * Math.cos(angle), y: 160 + radius * Math.sin(angle) };
    });
    expect(recognize(drawn([closedPath(regularPolygon(3))]).document)).toBeNull();
    expect(recognize(drawn([closedPath(star)]).document)).toBeNull();
  });

  it('converts what is beside a polygon that stays ink, and leaves the polygon in the sketch', () => {
    const octagon = regularPolygon(8, { center: { x: 160, y: 400 } });
    const { state, command } = convert(drawn([closedPath(octagon), rectangle(B)]));
    expect(command.nodes.map((node) => node.shape)).toEqual(['rectangle']);
    expect(command.conversion.strokeIds).toEqual(['s2']);
    // The octagon is no node, so a line to it has nothing to attach to there.
    const line = drawn([pts([225, 400], [455, 190])], state);
    expect(recognize(line.document)).toBeNull();
  });

  it('leaves a circle node alone that the first version made from a hexagon outline (FR-063)', () => {
    // What a document saved by the first version holds: the hexagon outline is the stroke
    // of a circle node.
    const fresh = drawn([closedPath(HEXAGON)]);
    const now = recognize(fresh.document)!;
    const then: ConvertCommand = {
      ...now,
      nodes: now.nodes.map((node) => ({ ...node, shape: 'circle' as const })),
    };
    const old = unwrap(perform(fresh, then));
    expect(old.document.nodes[0]).toMatchObject({ id: 'n1', shape: 'circle', strokeIds: ['s1'] });
    expect(recognize(old.document)).toBeNull();

    const { state, command } = convert(drawn([rectangle(B)], old));
    expect(command.nodes.map((node) => node.id)).toEqual(['n2']);
    expect(state.document.nodes[0]).toEqual(old.document.nodes[0]);
    expect(mermaidOf(state)).toEqual(['    n1(("Node 1"))', '    n2["Node 2"]']);
  });

  it('is the same every time for the same document (FR-075)', () => {
    const state = drawn([
      closedPath(HEXAGON),
      closedPath(regularPolygon(5, { center: { x: 500, y: 300 } })),
    ]);
    expect(recognize(state.document)).toEqual(recognize(state.document));
    expect(recognize(state.document)!.nodes.map((node) => node.shape)).toEqual(['hexagon']);
  });
});

// specs/002-recognition-gaps, User Story 3.
describe('recognize: a shape with strokes drawn over its outline again', () => {
  const [TOP, RIGHT, BOTTOM, LEFT] = sides(A);
  /** The top side of A again, a few pixels off. */
  const TOP_AGAIN = along([
    { x: 104, y: 103 },
    { x: 216, y: 102 },
  ]);
  const WHOLE = {
    id: 'n1',
    shape: 'rectangle',
    bounds: A,
    label: null,
    strokeIds: ['s1', 's2', 's3', 's4', 's5'],
  };

  it('recognizes a rectangle with one side drawn twice, and gives it all five strokes (scenario 1)', () => {
    const { state, command } = convert(drawn([TOP, RIGHT, BOTTOM, LEFT, TOP_AGAIN]));
    expect(command.nodes).toEqual([WHOLE]);
    expect(command.connections).toEqual([]);
    expect(command.conversion).toEqual({
      id: 'c1',
      strokeIds: ['s1', 's2', 's3', 's4', 's5'],
      nodeIds: ['n1'],
      connectionIds: [],
      amendedConnectionIds: [],
    });
    expect(generateMermaid(state.document)).toBe('flowchart TD\n    n1["Node 1"]');
  });

  it('gives the same node whatever the order of the five strokes (scenario 2)', () => {
    const paths = [TOP, TOP_AGAIN, RIGHT, BOTTOM, LEFT];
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
      const command = recognize(drawn(order.map((index) => paths[index]!)).document);
      expect(command?.nodes, order.join()).toEqual([WHOLE]);
      expect(command?.conversion.strokeIds, order.join()).toEqual(WHOLE.strokeIds);
    }
  });

  it('gives the same node when the second stroke of the side was drawn the other way', () => {
    const backwards = timed([...TOP_AGAIN].reverse());
    expect(convert(drawn([TOP, backwards, RIGHT, BOTTOM, LEFT])).command.nodes).toEqual([WHOLE]);
    expect(convert(drawn([backwards, RIGHT, BOTTOM, LEFT, TOP])).command.nodes).toEqual([WHOLE]);
  });

  it('leaves an arrowhead that joins a connection out of a new shape whose outline it lies along', () => {
    // A and B joined by a plain line, converted. Then an arrowhead at the B end of the line,
    // and a new box whose bottom side and corner are within 12 px of all of the arrowhead.
    const before = convert(drawn([rectangle(A), rectangle(B), A_TO_B])).state;
    const head = pts([383, 132], [395, 140], [383, 148]);
    const beside = box(300, 83, 90, 55);
    const { command } = convert(drawn([head, rectangle(beside)], before));
    expect(command.amendments.map((amendment) => amendment.after.strokeIds)).toEqual([
      ['s3', 's4'],
    ]);
    expect(command.nodes).toEqual([
      { id: 'n3', shape: 'rectangle', bounds: beside, label: null, strokeIds: ['s5'] },
    ]);
  });

  it('recognizes the shape when the two overlapping strokes came before an earlier pause (scenario 3)', () => {
    const pair = drawn([TOP, TOP_AGAIN]);
    expect(recognize(pair.document)).toBeNull();
    // A pass in between, with one more side, finds nothing either.
    const three = drawn([RIGHT], pair);
    expect(recognize(three.document)).toBeNull();
    const { command } = convert(drawn([BOTTOM, LEFT], three));
    expect(command.nodes).toEqual([WHOLE]);
  });

  it('recognizes a one-stroke shape with a side drawn again, and gives it both strokes', () => {
    const { command } = convert(drawn([rectangle(A), TOP_AGAIN]));
    expect(command.nodes).toEqual([{ ...WHOLE, strokeIds: ['s1', 's2'] }]);
    const first = convert(drawn([TOP_AGAIN, rectangle(A)]));
    expect(first.command.nodes).toEqual([{ ...WHOLE, strokeIds: ['s1', 's2'] }]);
  });

  it('takes in several strokes that go over the outline again', () => {
    const rightAgain = along([
      { x: 223, y: 108 },
      { x: 222, y: 172 },
    ]);
    const corner = along([
      { x: 140, y: 178 },
      { x: 102, y: 177 },
      { x: 103, y: 140 },
    ]);
    const { command } = convert(drawn([TOP_AGAIN, TOP, RIGHT, rightAgain, BOTTOM, LEFT, corner]));
    expect(command.nodes).toEqual([
      { ...WHOLE, strokeIds: ['s1', 's2', 's3', 's4', 's5', 's6', 's7'] },
    ]);
  });

  describe('the shape and its box (FR-066)', () => {
    it('are the same with and without the extra stroke, also when it runs outside the box', () => {
      const outside = along([
        { x: 96, y: 95 },
        { x: 226, y: 94 },
      ]);
      const without = convert(drawn([TOP, RIGHT, BOTTOM, LEFT])).command.nodes[0]!;
      const withIt = convert(drawn([TOP, RIGHT, BOTTOM, LEFT, outside])).command.nodes[0]!;
      expect(without.bounds).toEqual(A);
      expect(withIt).toEqual({ ...without, strokeIds: ['s1', 's2', 's3', 's4', 's5'] });
    });

    it('come from the stroke that the search joins on, of two that would both do', () => {
      // Either stroke of the top side closes the outline. The search begins with the one
      // drawn first, so that one gives the box; the other is taken in. The two boxes differ
      // by no more than the strokes do, which is less than the retrace tolerance.
      const outside = along([
        { x: 96, y: 95 },
        { x: 226, y: 94 },
      ]);
      const { command } = convert(drawn([outside, RIGHT, BOTTOM, LEFT, TOP]));
      expect(command.nodes).toEqual([{ ...WHOLE, bounds: box(96, 94, 130, 86) }]);
      const other = convert(drawn([TOP, RIGHT, BOTTOM, LEFT, outside])).command;
      expect(other.nodes).toEqual([WHOLE]);
    });
  });

  describe('strokes that are not taken in (scenario 4, FR-065)', () => {
    it('leaves a stroke that crosses the inside as ink', () => {
      const across = along([
        { x: 102, y: 140 },
        { x: 218, y: 141 },
      ]);
      const { command } = convert(drawn([TOP, RIGHT, BOTTOM, LEFT, across]));
      expect(command.nodes).toEqual([{ ...WHOLE, strokeIds: ['s1', 's2', 's3', 's4'] }]);
      expect(command.conversion.strokeIds).toEqual(['s1', 's2', 's3', 's4']);
    });

    it('leaves a stroke that begins on the outline and leads away from it as ink', () => {
      const away = along([
        { x: 180, y: 101 },
        { x: 221, y: 100 },
        { x: 260, y: 70 },
      ]);
      const { command } = convert(drawn([rectangle(A), away]));
      expect(command.nodes).toEqual([{ ...WHOLE, strokeIds: ['s1'] }]);
      expect(command.conversion.strokeIds).toEqual(['s1']);
    });

    it('leaves a stroke as ink that is a little too far from the outline anywhere', () => {
      const near = along([
        { x: 120, y: 112 },
        { x: 200, y: 112 },
      ]);
      const far = along([
        { x: 120, y: 112 },
        { x: 160, y: 113 },
        { x: 200, y: 112 },
      ]);
      expect(convert(drawn([rectangle(A), near])).command.nodes[0]!.strokeIds).toEqual([
        's1',
        's2',
      ]);
      expect(convert(drawn([rectangle(A), far])).command.nodes[0]!.strokeIds).toEqual(['s1']);
    });

    it('makes a connection of a line that joins two nodes, however near it runs to an outline', () => {
      // B is drawn 8 px to the right of A, and a short line crosses the gap.
      const beside = box(228, 100, 120, 80);
      const bridge = pts([216, 140], [232, 140]);
      const { command } = convert(drawn([rectangle(A), rectangle(beside), bridge]));
      expect(command.nodes.map((node) => node.strokeIds)).toEqual([['s1'], ['s2']]);
      expect(command.connections).toHaveLength(1);
      expect(command.connections[0]).toMatchObject({ from: 'n1', to: 'n2', strokeIds: ['s3'] });
    });

    it('leaves an arrowhead with its arrow, however near it is to an outline', () => {
      // The arrowhead lies within 12 px of the left side of B along its whole length.
      const line = pts([225, 140], [397, 140]);
      const headAtB = pts([390, 134], [398, 140], [390, 146]);
      const { command } = convert(drawn([rectangle(A), rectangle(B), line, headAtB]));
      expect(command.nodes.map((node) => node.strokeIds)).toEqual([['s1'], ['s2']]);
      expect(command.connections[0]).toMatchObject({
        direction: 'directed',
        strokeIds: ['s3', 's4'],
      });
    });

    it('leaves a stroke along a node from an earlier conversion as ink', () => {
      const first = convert(drawn([TOP, RIGHT, BOTTOM, LEFT])).state;
      const later = drawn([TOP_AGAIN], first);
      expect(recognize(later.document)).toBeNull();
      // Also when something else is converted in the same pass.
      const { command } = convert(drawn([rectangle(B)], later));
      expect(command.nodes.map((node) => [node.id, node.strokeIds])).toEqual([['n2', ['s6']]]);
      expect(command.conversion.strokeIds).toEqual(['s6']);
    });

    it('does not take a stroke from an outline that was found but not accepted', () => {
      // A frame around A is a grouping and no node; its sides run nowhere near A's outline.
      // Two of its sides are drawn 10 px outside A, though: within reach of A's outline.
      const frame = sides(box(90, 90, 140, 100));
      const { command } = convert(drawn([rectangle(A), ...frame]));
      expect(command.nodes).toEqual([{ ...WHOLE, strokeIds: ['s1'] }]);
      expect(command.conversion.strokeIds).toEqual(['s1']);
    });
  });

  describe('a stroke that runs along two outlines', () => {
    // Two rectangles 8 px apart, and a stroke down the gap between them.
    const beside = box(228, 100, 120, 80);
    const down = (x: number): Point[] =>
      along([
        { x, y: 115 },
        { x, y: 165 },
      ]);

    it('goes to the outline it is nearer to', () => {
      const nearerA = convert(drawn([rectangle(A), rectangle(beside), down(223)])).command;
      expect(nearerA.nodes.map((node) => node.strokeIds)).toEqual([['s1', 's3'], ['s2']]);
      const nearerB = convert(drawn([rectangle(A), rectangle(beside), down(225)])).command;
      expect(nearerB.nodes.map((node) => node.strokeIds)).toEqual([['s1'], ['s2', 's3']]);
    });

    it('goes to the earlier shape when it is as near to both', () => {
      const { command } = convert(drawn([rectangle(A), rectangle(beside), down(224)]));
      expect(command.nodes.map((node) => node.strokeIds)).toEqual([['s1', 's3'], ['s2']]);
      const swapped = convert(drawn([rectangle(beside), rectangle(A), down(224)])).command;
      expect(swapped.nodes.map((node) => [node.bounds.x, node.strokeIds])).toEqual([
        [228, ['s1', 's3']],
        [100, ['s2']],
      ]);
    });
  });

  describe('a whole outline drawn twice', () => {
    it('gives no node when it is two closed strokes, as before', () => {
      expect(recognize(drawn([rectangle(A), rectangle(A)]).document)).toBeNull();
    });

    it('gives no node when it is eight single sides', () => {
      expect(recognize(drawn([...sides(A), ...sides(A)]).document)).toBeNull();
      expect(
        recognize(drawn([TOP, TOP, RIGHT, RIGHT, BOTTOM, BOTTOM, LEFT, LEFT]).document),
      ).toBeNull();
    });
  });

  it('gives every stroke back as it was drawn when the conversion is undone (scenario 5)', () => {
    const before = drawn([TOP, TOP_AGAIN, RIGHT, BOTTOM, LEFT]);
    const { state } = convert(before);
    expect(state.document.nodes).toEqual([WHOLE]);
    const undone = unwrap(undo(state));
    expect(undone.document.nodes).toEqual([]);
    expect(undone.document.strokes).toEqual(
      before.document.strokes.map((stroke) => ({ ...stroke, held: true })),
    );
    expect(recognize(undone.document)).toBeNull();
    expect(unwrap(redo(undone)).document).toEqual(state.document);
  });

  it('is the same every time for the same document (FR-075)', () => {
    const state = drawn([TOP_AGAIN, RIGHT, TOP, BOTTOM, LEFT]);
    expect(recognize(state.document)).toEqual(recognize(state.document));
    expect(recognize(structuredClone(state.document))).toEqual(recognize(state.document));
  });
});

// specs/002-recognition-gaps, User Story 4.
describe('recognize: long shapes drawn at an angle', () => {
  // 200 by 80 about (400, 300).
  const LONG = box(300, 260, 200, 80);
  const MIDDLE = { x: 400, y: 300 };
  /** The stroke turned about the middle of its box. */
  const slanted = (path: readonly Vec[], degrees: number): Point[] =>
    timed(turnedAbout(path, center(boundsOf(path)), degrees));
  /** A point of the upright figure, where it lies when the figure is turned about its middle. */
  const asDrawn = (x: number, y: number, degrees: number): Vec =>
    turnedAbout([{ x, y }], MIDDLE, degrees)[0]!;
  const expectBox = (bounds: Bounds, expected: Bounds): void => {
    expect(Math.abs(bounds.x - expected.x)).toBeLessThan(0.5);
    expect(Math.abs(bounds.y - expected.y)).toBeLessThan(0.5);
    expect(Math.abs(bounds.width - expected.width)).toBeLessThan(0.5);
    expect(Math.abs(bounds.height - expected.height)).toBeLessThan(0.5);
  };
  const STANDING = box(360, 200, 80, 200);

  it.each([
    [30, LONG],
    [45, LONG],
    [-45, LONG],
    [60, STANDING],
    [120, STANDING],
    [160, LONG],
  ])(
    'makes one upright rectangle node of a long rectangle turned by %i degrees (scenarios 1, 3)',
    (degrees, expected) => {
      const { state, command } = convert(drawn([slanted(rectangle(LONG), degrees)]));
      expect(command.nodes).toHaveLength(1);
      expect(command.nodes[0]).toMatchObject({ id: 'n1', shape: 'rectangle', strokeIds: ['s1'] });
      // Its own length and width, about the middle of the drawing, along the nearer of
      // horizontal and vertical (FR-069).
      expectBox(command.nodes[0]!.bounds, expected);
      expect(generateMermaid(state.document)).toBe('flowchart TD\n    n1["Node 1"]');
    },
  );

  it.each([
    ['rounded', (): Vec[] => roundedOutline(200, 80, 20)],
    ['circle', (): Vec[] => ellipse(LONG)],
    ['diamond', (): Vec[] => diamond(LONG)],
    ['hexagon', (): Vec[] => closedPath(flatHexagon(300, 260, 200, 80))],
  ] as const)(
    'makes a %s node of that shape drawn long and turned (scenario 2)',
    (shape, figure) => {
      for (const degrees of [30, 45, 60, -35]) {
        const upright = figure();
        const { command } = convert(drawn([slanted(upright, degrees)]));
        expect(command.nodes.map((node) => node.shape)).toEqual([shape]);
        const own = boundsOf(upright);
        const lying = Math.abs(degrees) <= 45;
        const middle = center(own);
        expectBox(
          command.nodes[0]!.bounds,
          lying ? own : box(middle.x - 40, middle.y - 100, 80, 200),
        );
      }
    },
  );

  const closedPath = (path: readonly Vec[]): Vec[] => along([...path, path[0]!]);

  it('makes a node of a long shape drawn at an angle with several strokes', () => {
    const turned = sides(LONG).map((side) => timed(turnedAbout(side, MIDDLE, 40)));
    const { command } = convert(drawn(turned));
    expect(command.nodes).toHaveLength(1);
    expect(command.nodes[0]).toMatchObject({
      shape: 'rectangle',
      strokeIds: ['s1', 's2', 's3', 's4'],
    });
    expectBox(command.nodes[0]!.bounds, LONG);
  });

  describe('a shape that is not long, or hardly tilted (scenarios 4, 5)', () => {
    const SQUARE = box(350, 250, 100, 100);

    it('makes a diamond of a square on its corner, in the box it was drawn in', () => {
      const stroke = slanted(rectangle(SQUARE), 45);
      const { command } = convert(drawn([stroke]));
      expect(command.nodes).toEqual([
        { id: 'n1', shape: 'diamond', bounds: boundsOf(stroke), label: null, strokeIds: ['s1'] },
      ]);
    });

    it('leaves a square turned by 25 degrees as ink, as the first version does', () => {
      expect(recognize(drawn([slanted(rectangle(SQUARE), 25)]).document)).toBeNull();
      expect(recognize(drawn([slanted(rectangle(SQUARE), -20)]).document)).toBeNull();
    });

    it('gives a slightly tilted shape the box of its strokes, as the first version does', () => {
      for (const figure of [rectangle(LONG), rectangle(SQUARE), ellipse(LONG)]) {
        for (const degrees of [8, -12, 14]) {
          const stroke = slanted(figure, degrees);
          const { command } = convert(drawn([stroke]));
          expect(command.nodes).toHaveLength(1);
          expect(command.nodes[0]!.bounds).toEqual(boundsOf(stroke));
        }
      }
    });

    it('gives a long shape the straightened box from just beyond 15 degrees', () => {
      const within = slanted(ellipse(LONG), 14.5);
      expect(convert(drawn([within])).command.nodes[0]!.bounds).toEqual(boundsOf(within));
      const beyond = slanted(ellipse(LONG), 15.5);
      expectBox(convert(drawn([beyond])).command.nodes[0]!.bounds, LONG);
      expect(boundsOf(beyond).height).toBeGreaterThan(90);
    });
  });

  describe('a line drawn in the same pause (scenario 6, FR-070)', () => {
    // The bar turned by 45 degrees; its far end as drawn is at about (470.7, 370.7).
    const bar = slanted(rectangle(LONG), 45);
    const other = box(600, 400, 120, 80);
    const end = asDrawn(503, 300, 45);
    const line = pts([end.x, end.y], [596, 440]);

    it('becomes a connection from the slanted shape when it starts at its outline', () => {
      const { command } = convert(drawn([bar, rectangle(other), line]));
      expect(command.nodes.map((node) => node.shape)).toEqual(['rectangle', 'rectangle']);
      expect(command.connections).toEqual([
        {
          id: 'e1',
          from: 'n1',
          to: 'n2',
          direction: 'undirected',
          label: null,
          path: [end, { x: 596, y: 440 }],
          strokeIds: ['s3'],
        },
      ]);
    });

    it('becomes a connection to the slanted shape, with its arrowhead', () => {
      const arrow = pts(
        [596, 440],
        [end.x, end.y],
        [end.x + 14, end.y - 2],
        [end.x, end.y],
        [end.x + 8, end.y + 12],
      );
      const { command } = convert(drawn([rectangle(other), bar, arrow]));
      expect(command.connections).toHaveLength(1);
      expect(command.connections[0]).toMatchObject({ from: 'n1', to: 'n2', direction: 'directed' });
    });

    it('stays ink when it starts in an empty corner of the box around the slanted shape', () => {
      // The bar as drawn spans 301 to 499 both ways; (485, 215) is inside that square and
      // 100 px from the bar.
      const stray = pts([485, 215], [596, 440]);
      const { command } = convert(drawn([bar, rectangle(other), stray]));
      expect(command.nodes).toHaveLength(2);
      expect(command.connections).toEqual([]);
      expect(command.conversion.strokeIds).toEqual(['s1', 's2']);
    });

    it('does not count as a side of a shape when it joins a slanted shape and another node', () => {
      // Two lines between the same two shapes close on each other; they are connections.
      const second = pts([end.x - 6, end.y + 6], [590, 470]);
      const { command } = convert(drawn([bar, rectangle(other), line, second]));
      expect(command.nodes).toHaveLength(2);
      expect(command.connections).toHaveLength(2);
    });

    it('attaches to the upright node in a later pause, where the tidy shape is shown', () => {
      const first = convert(drawn([bar, rectangle(other)])).state;
      // From the right side of the upright box.
      const fromBox = drawn([pts([503, 300], [596, 440])], first);
      expect(convert(fromBox).command.connections).toHaveLength(1);
      // From where the outline was drawn, which is no longer where the node is.
      const fromInk = drawn([line], first);
      expect(recognize(fromInk.document)).toBeNull();
    });
  });

  describe('shapes around other shapes (001 FR-015)', () => {
    it('takes a frame around a slanted shape as a grouping, and the slanted shape as a node', () => {
      const frame = rectangle(box(250, 150, 300, 300));
      const { command } = convert(drawn([frame, slanted(rectangle(LONG), 45)]));
      expect(command.nodes).toHaveLength(1);
      expect(command.nodes[0]).toMatchObject({ id: 'n1', shape: 'rectangle', strokeIds: ['s2'] });
      expectBox(command.nodes[0]!.bounds, LONG);
    });

    it('judges by where the strokes are, not by where the upright node will be', () => {
      // A bar of 300 by 60 turned by 30 degrees reaches to x = 544.9; its upright box
      // reaches to 550. A small circle about (548, 300) is in the box and not in the drawing.
      const bar = slanted(rectangle(box(250, 270, 300, 60)), 30);
      expect(boundsOf(bar).x + boundsOf(bar).width).toBeLessThan(546);
      const dot = ellipse(box(534, 286, 28, 28));
      const { command } = convert(drawn([bar, dot]));
      expect(command.nodes.map((node) => node.shape)).toEqual(['rectangle', 'circle']);
      expectBox(command.nodes[0]!.bounds, box(250, 270, 300, 60));
    });

    it('judges a slanted shape by where its strokes are when another shape is drawn over it', () => {
      // A square of 150 px on the middle of the bar. The bar's strokes cover more ground
      // (198 px each way) than the square, so the bar is the one drawn around the other.
      // By its upright box (200 by 80) it would be the smaller, and neither would be a node.
      const square = rectangle(box(325, 225, 150, 150));
      const { command } = convert(drawn([slanted(rectangle(LONG), 45), square]));
      expect(command.nodes).toHaveLength(1);
      expect(command.nodes[0]).toMatchObject({ shape: 'rectangle', strokeIds: ['s2'] });
      expect(command.nodes[0]!.bounds).toEqual(box(325, 225, 150, 150));
    });
  });

  it('takes a side drawn again into a slanted shape (User Story 3)', () => {
    const turned = sides(LONG).map((side) => timed(turnedAbout(side, MIDDLE, 30)));
    const again = timed(
      turnedAbout(
        along([
          { x: 310, y: 262 },
          { x: 490, y: 263 },
        ]),
        MIDDLE,
        30,
      ),
    );
    const { command } = convert(drawn([...turned, again]));
    expect(command.nodes).toHaveLength(1);
    expect(command.nodes[0]!.strokeIds).toEqual(['s1', 's2', 's3', 's4', 's5']);
    expectBox(command.nodes[0]!.bounds, LONG);
  });

  it('gives an equal command for one pass with all four behaviors, fresh and remembered (FR-075)', () => {
    // An earlier pass: two rectangles and a line between them.
    const before = convert(drawn([rectangle(A), rectangle(B), A_TO_B])).state;
    const [top, right, bottom, left] = sides(box(100, 300, 120, 80));
    const state = drawn(
      [
        // An arrowhead for the line that is a connection already.
        HEAD_AT_B,
        // A hexagon.
        timed(closedPath(flatHexagon(100, 450, 140, 70))),
        // A rectangle with its top side drawn twice.
        top,
        along([
          { x: 104, y: 303 },
          { x: 216, y: 302 },
        ]),
        right,
        bottom,
        left,
        // A long ellipse at an angle.
        slanted(ellipse(box(500, 400, 200, 80)), 40),
      ],
      before,
    );
    const remembered = recognize(state.document);
    expect(recognize(state.document)).toEqual(remembered);
    // A copy shares no stroke with the document, so nothing is remembered for it.
    const fresh = recognize(structuredClone(state.document));
    expect(fresh).toEqual(remembered);

    expect(remembered!.amendments.map((amendment) => amendment.after.direction)).toEqual([
      'directed',
    ]);
    expect(remembered!.nodes.map((node) => [node.id, node.shape, node.strokeIds])).toEqual([
      ['n3', 'hexagon', ['s5']],
      ['n4', 'rectangle', ['s6', 's7', 's8', 's9', 's10']],
      ['n5', 'circle', ['s11']],
    ]);
    expectBox(remembered!.nodes[2]!.bounds, box(500, 400, 200, 80));
    expect(remembered!.conversion.strokeIds).toEqual([
      's4',
      's5',
      's6',
      's7',
      's8',
      's9',
      's10',
      's11',
    ]);
    const { state: after } = convert(state);
    expect(unwrap(undo(after)).document.nodes).toEqual(before.document.nodes);
  });
});
