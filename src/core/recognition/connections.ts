import {
  center,
  contains,
  distance,
  distanceToBounds,
  distanceToPath,
  grow,
  pathLength,
  type Bounds,
  type Vec,
} from '../geometry';
import type { ConnectionDirection, Stroke } from '../model';
import { findShaft, isSeparateHead, measureHead, type Shaft } from './arrowheads';
import { remembered } from './memo';
import { ATTACH_MARGIN_PX, ATTACH_MARGIN_RATIO } from './thresholds';

/** What connection recognition needs to know about a node: where it is. */
export interface NodeBox {
  readonly id: string;
  readonly bounds: Bounds;
  /**
   * For a shape that was drawn at an angle and whose box is the straightened one (002 research
   * R14): how the drawing is turned from that box. A line end is turned back the same way
   * before it is tested against the box, so that it attaches where the outline was drawn.
   */
  readonly turn?: Turn;
}

/** A turn about `pivot` by `radians` (positive is clockwise on screen). */
export interface Turn {
  readonly pivot: Vec;
  readonly radians: number;
}

/** The point as it lies when the turn is taken back. */
function turnedBack(point: Vec, turn: Turn): Vec {
  const cos = Math.cos(turn.radians);
  const sin = Math.sin(turn.radians);
  const dx = point.x - turn.pivot.x;
  const dy = point.y - turn.pivot.y;
  return { x: turn.pivot.x + dx * cos + dy * sin, y: turn.pivot.y - dx * sin + dy * cos };
}

/** A connection found among the strokes, before it is given an id. */
export interface FoundConnection {
  readonly from: string;
  readonly to: string;
  readonly direction: ConnectionDirection;
  /** The line from the `from` end to the `to` end. */
  readonly path: readonly Vec[];
  /** The line's stroke first, then any arrowhead strokes in drawing order. */
  readonly strokes: readonly Stroke[];
}

/** A connection that exists already, as far as finding its late arrowheads needs it. */
export interface ExistingLine {
  readonly id: string;
  /** The line from its `from` end to its `to` end. */
  readonly path: readonly Vec[];
}

/** Arrowhead strokes found at the ends of a connection that exists already (research R11). */
export interface FoundAmendment {
  /** The id of the connection. */
  readonly id: string;
  /** The arrowhead strokes that join it, in drawing order. */
  readonly strokes: readonly Stroke[];
  /** Whether one of them is at the start of the connection's path, its `from` end. */
  readonly headAtFrom: boolean;
  /** Whether one of them is at the end of the connection's path, its `to` end. */
  readonly headAtTo: boolean;
}

/** What the open strokes of a pass are: new connections, and arrowheads for earlier ones. */
export interface FoundLinks {
  /** In the order their lines were drawn. */
  readonly connections: readonly FoundConnection[];
  /** One for each existing connection that gained an arrowhead, in the order they were given. */
  readonly amendments: readonly FoundAmendment[];
}

/** How far outside a node's box a line end may be and still attach to it. */
export function attachMargin(bounds: Bounds): number {
  return Math.max(ATTACH_MARGIN_PX, ATTACH_MARGIN_RATIO * Math.min(bounds.width, bounds.height));
}

/** A node together with the area in which a line end attaches to it. */
interface Target {
  readonly node: NodeBox;
  readonly reach: Bounds;
}

// Remembered for a list of nodes, because every line end of a pass is tried against the same
// list.
const targetsOf = remembered((nodes: readonly NodeBox[]): readonly Target[] =>
  nodes.map((node) => ({ node, reach: grow(node.bounds, attachMargin(node.bounds)) })),
);

/**
 * The node that a line end attaches to: the nearest node whose box, grown by its margin,
 * contains the point. Nodes equally near are told apart by their centers, then by order.
 * For a node with a turn, the point is taken where it lies once the turn is taken back.
 */
export function attachTo(point: Vec, nodes: readonly NodeBox[]): string | null {
  let best: { id: string; gap: number; toCenter: number } | null = null;
  for (const { node, reach } of targetsOf(nodes)) {
    const place = node.turn === undefined ? point : turnedBack(point, node.turn);
    if (!contains(reach, place)) {
      continue;
    }
    const gap = distanceToBounds(node.bounds, place);
    const toCenter = distance(center(node.bounds), place);
    if (best === null || gap < best.gap || (gap === best.gap && toCenter < best.toCenter)) {
      best = { id: node.id, gap, toCenter };
    }
  }
  return best?.id ?? null;
}

interface Line {
  readonly stroke: Stroke;
  readonly shaft: Shaft;
  readonly startNode: string;
  readonly endNode: string;
}

/** The stroke as a line between two different nodes, or `null` when it is not one. */
function asLine(stroke: Stroke, nodes: readonly NodeBox[]): Line | null {
  const shaft = findShaft(stroke.points);
  const startNode = attachTo(shaft.path[0]!, nodes);
  if (startNode === null) {
    return null;
  }
  const endNode = attachTo(shaft.path[shaft.path.length - 1]!, nodes);
  if (endNode === null || startNode === endNode) {
    return null;
  }
  return { stroke, shaft, startNode, endNode };
}

/** Whether the stroke joins two different nodes, and so is a connection's line. */
export function joinsTwoNodes(stroke: Stroke, nodes: readonly NodeBox[]): boolean {
  return asLine(stroke, nodes) !== null;
}

/** One end of a line at which an arrowhead may be drawn. */
interface LineEnd {
  /** The line's place among the new lines followed by the existing connections. */
  readonly line: number;
  /** Whether this is the end where the line's path starts. */
  readonly atStart: boolean;
  readonly tip: Vec;
  /** The length of the line, which limits how long its arrowhead may be. */
  readonly length: number;
}

function endsOf(path: readonly Vec[], line: number): [LineEnd, LineEnd] {
  const length = pathLength(path);
  return [
    { line, atStart: true, tip: path[0]!, length },
    { line, atStart: false, tip: path[path.length - 1]!, length },
  ];
}

/**
 * Finds the connections among open strokes (research R4), and the arrowheads among them that
 * belong to connections made by an earlier conversion (research R11). Strokes are given in
 * drawing order and connections are returned in the order their lines were drawn. A stroke
 * that is neither a line between two different nodes nor an arrowhead of a line is left out,
 * and stays a sketch.
 */
export function findConnections(
  strokes: readonly Stroke[],
  nodes: readonly NodeBox[],
  existing: readonly ExistingLine[] = [],
): FoundLinks {
  const lines: Line[] = [];
  const others: Stroke[] = [];
  for (const stroke of strokes) {
    const line = asLine(stroke, nodes);
    if (line === null) {
      others.push(stroke);
    } else {
      lines.push(line);
    }
  }

  // Each remaining stroke may be the arrowhead of one line end: the nearest one it fits. The
  // lines of this pass and the connections that exist already are tried alike, by the same
  // test. The new lines come first, so that of two ends equally near, the new line's wins.
  // Strokes are visited in drawing order, so each line's arrowheads end up in that order too.
  const ends = [
    ...lines.flatMap(({ shaft }, line) => endsOf(shaft.path, line)),
    ...existing.flatMap(({ path }, index) => endsOf(path, lines.length + index)),
  ];
  const heads = [...lines, ...existing].map((): { stroke: Stroke; atStart: boolean }[] => []);
  for (const stroke of others) {
    const head = measureHead(stroke.points);
    let best: { line: number; atStart: boolean; gap: number } | null = null;
    for (const { line, atStart, tip, length } of ends) {
      if (!isSeparateHead(head, tip, length)) {
        continue;
      }
      const gap = distanceToPath(tip, stroke.points);
      if (best === null || gap < best.gap) {
        best = { line, atStart, gap };
      }
    }
    if (best !== null) {
      heads[best.line]!.push({ stroke, atStart: best.atStart });
    }
  }

  const amendments = existing.flatMap(({ id }, index): FoundAmendment[] => {
    const own = heads[lines.length + index]!;
    if (own.length === 0) {
      return [];
    }
    return [
      {
        id,
        strokes: own.map((head) => head.stroke),
        headAtFrom: own.some((head) => head.atStart),
        headAtTo: own.some((head) => !head.atStart),
      },
    ];
  });

  const connections = lines.map((line, index): FoundConnection => {
    const own = heads[index]!;
    const headAtStart = line.shaft.headAtStart || own.some((head) => head.atStart);
    const headAtEnd = line.shaft.headAtEnd || own.some((head) => !head.atStart);
    // With a head only at the start, the line points at the node where it was begun.
    const backwards = headAtStart && !headAtEnd;
    return {
      from: backwards ? line.endNode : line.startNode,
      to: backwards ? line.startNode : line.endNode,
      direction: direction(headAtStart, headAtEnd),
      path: backwards ? [...line.shaft.path].reverse() : line.shaft.path,
      strokes: [line.stroke, ...own.map((head) => head.stroke)],
    };
  });
  return { connections, amendments };
}

function direction(headAtStart: boolean, headAtEnd: boolean): ConnectionDirection {
  if (headAtStart && headAtEnd) {
    return 'bidirectional';
  }
  return headAtStart || headAtEnd ? 'directed' : 'undirected';
}
