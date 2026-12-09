import { area, boundsOf, center, contains, grow, type Bounds, type Vec } from '../geometry';
import {
  eligibleStrokes,
  formatId,
  type Connection,
  type ConnectionAmendment,
  type ConvertCommand,
  type DiagramDocument,
  type DiagramNode,
  type NodeShape,
  type Stroke,
} from '../model';
import {
  findConnections,
  joinsTwoNodes,
  type FoundAmendment,
  type NodeBox,
  type Turn,
} from './connections';
import { chainOutlines, type Outline } from './outlines';
import { retraceDistance } from './retrace';
import { fitShape, isClosed } from './shape-fit';
import { RETRACE_TOLERANCE_PX } from './thresholds';

/** An outline recognized as a shape, before it is given an id. */
interface Candidate {
  readonly strokes: readonly Stroke[];
  /** The points of those strokes joined end to end, going once around. */
  readonly outline: readonly Vec[];
  readonly shape: NodeShape;
  /** The box of the strokes as they were drawn. */
  readonly drawn: Bounds;
  /**
   * The box of the node: the box as drawn or, for a long shape drawn at an angle, the box of
   * the outline straightened (research R14).
   */
  readonly bounds: Bounds;
  /** For a shape with a straightened box: how the drawing is turned from it. */
  readonly turn: Turn | null;
  /** Position of its earliest stroke in drawing order; candidates become nodes in this order. */
  readonly order: number;
}

function toCandidate(outline: Outline, orderOf: ReadonlyMap<string, number>): Candidate | null {
  const outcome = fitShape(outline.points);
  if (!outcome.ok) {
    return null;
  }
  const { shape, tilt, straightened } = outcome.fit;
  const drawn = boundsOf(outline.strokes.flatMap((stroke) => stroke.points));
  return {
    strokes: outline.strokes,
    outline: outline.points,
    shape,
    drawn,
    bounds: straightened?.bounds ?? drawn,
    turn: straightened === null ? null : { pivot: straightened.pivot, radians: tilt },
    order: orderOf.get(outline.strokes[0]!.id)!,
  };
}

/** The shape as connection recognition sees it within the pass that finds it. */
function toBox(id: string, candidate: Candidate): NodeBox {
  const box = { id, bounds: candidate.bounds };
  return candidate.turn === null ? box : { ...box, turn: candidate.turn };
}

/**
 * Whether a shape with the box `outer` is drawn around one with the box `inner`: it covers the
 * other's middle and is not the smaller of the two. (A small shape in the middle of a large
 * one covers the large one's middle as well, but it is inside it, not around it.)
 */
function isAround(outer: Bounds, inner: Bounds): boolean {
  return contains(outer, center(inner)) && area(outer) >= area(inner);
}

const isShape = (points: readonly Vec[]): boolean => fitShape(points).ok;

/**
 * For each shape, the strokes that go over part of its outline again (research R13): of the
 * strokes given, those that run along the outline of one of the shapes for their whole
 * length. A stroke that runs along two outlines goes to the one it is nearer to on average,
 * and to the earlier shape when it is as near to both.
 */
function findRetraced(strokes: readonly Stroke[], shapes: readonly Candidate[]): Stroke[][] {
  const retraced: Stroke[][] = shapes.map(() => []);
  const reach = shapes.map((shape) => grow(shape.drawn, RETRACE_TOLERANCE_PX));
  for (const stroke of strokes) {
    let nearest = -1;
    let nearestDistance = Infinity;
    shapes.forEach((shape, index) => {
      // A stroke along the outline lies in the shape's box, give or take the tolerance. This
      // only saves work: a stroke that leaves the box is refused by `retraceDistance` too.
      // Stryker disable next-line ConditionalExpression,MethodExpression,BlockStatement: only saves work
      if (!stroke.points.every((point) => contains(reach[index]!, point))) {
        return;
      }
      const distance = retraceDistance(stroke.points, shape.outline);
      if (distance !== null && distance < nearestDistance) {
        nearest = index;
        nearestDistance = distance;
      }
    });
    retraced[nearest]?.push(stroke);
  }
  return retraced;
}

/**
 * The connection once the arrowheads found for it have joined it (research R11). Its direction
 * is the one it would have had if all of its arrowheads had been drawn with the line: the ends
 * that had an arrowhead keep it, and the ends that gained one have one now.
 */
function amend(before: Connection, found: FoundAmendment): Connection {
  const headAtFrom = found.headAtFrom || before.direction === 'bidirectional';
  const headAtTo = found.headAtTo || before.direction !== 'undirected';
  const joined: Connection = {
    ...before,
    strokeIds: [...before.strokeIds, ...found.strokes.map((stroke) => stroke.id)],
  };
  if (headAtFrom && headAtTo) {
    return { ...joined, direction: 'bidirectional' };
  }
  if (headAtTo) {
    return { ...joined, direction: 'directed' };
  }
  // The only arrowhead is at the end the line was started from, which only a line without a
  // direction can gain: it points at that node, so the connection is turned round.
  return {
    ...joined,
    direction: 'directed',
    from: before.to,
    to: before.from,
    path: [...before.path].reverse(),
  };
}

/**
 * Looks at every eligible stroke of the document and works out which of them are shapes,
 * which are connections, and which are arrowheads for connections that exist already
 * (research R2 to R4, R11). Returns the `convert` command that records the
 * result, or `null` when nothing is recognized. Strokes that are not confidently recognized
 * are simply not part of the command, so they stay in the sketch. The same document always
 * gives the same command.
 */
export function recognize(document: DiagramDocument): ConvertCommand | null {
  const eligible = eligibleStrokes(document);
  if (eligible.length === 0) {
    return null;
  }
  const orderOf = new Map(eligible.map((stroke, index) => [stroke.id, index]));
  const closed: Stroke[] = [];
  const open: Stroke[] = [];
  for (const stroke of eligible) {
    (isClosed(stroke.points) ? closed : open).push(stroke);
  }

  // Shapes drawn with one stroke.
  const candidates: Candidate[] = [];
  for (const stroke of closed) {
    const candidate = toCandidate({ strokes: [stroke], points: stroke.points }, orderOf);
    if (candidate !== null) {
      candidates.push(candidate);
    }
  }

  // A line that already joins two nodes is a connection, so it is kept out of the search for
  // shapes made of several strokes: two lines between the same nodes must not become a shape.
  const known: NodeBox[] = [
    ...document.nodes,
    ...candidates.map((candidate, index) => toBox(`?${index}`, candidate)),
  ];
  const loose = open.filter((stroke) => !joinsTwoNodes(stroke, known));
  // A chain of strokes that closes without being a shape does not keep its strokes from
  // other chains: a side drawn twice closes on itself (research R13).
  for (const outline of chainOutlines(loose, isShape)) {
    const candidate = toCandidate(outline, orderOf);
    if (candidate !== null) {
      candidates.push(candidate);
    }
  }
  candidates.sort((a, b) => a.order - b.order);

  // A shape drawn around other shapes is a grouping, not a node (FR-015). That is judged by
  // where the strokes are, also for a shape whose node will have a straightened box.
  const accepted = candidates.filter(
    (candidate) =>
      !document.nodes.some((node) => isAround(candidate.drawn, node.bounds)) &&
      !candidates.some((other) => other !== candidate && isAround(candidate.drawn, other.drawn)),
  );

  const outlined: DiagramNode[] = accepted.map((candidate, index) => ({
    id: formatId('node', document.nextIds.node + index),
    shape: candidate.shape,
    bounds: candidate.bounds,
    label: null,
    strokeIds: candidate.strokes.map((stroke) => stroke.id),
  }));

  const inOutlines = new Set(outlined.flatMap((node) => node.strokeIds));
  const lines = open.filter((stroke) => !inOutlines.has(stroke.id));
  // Within this pass a line attaches to a slanted shape where its outline was drawn.
  const boxes = accepted.map((candidate, index) => toBox(outlined[index]!.id, candidate));
  const links = findConnections(lines, [...document.nodes, ...boxes], document.connections);
  const connections: Connection[] = links.connections.map((found, index) => ({
    id: formatId('connection', document.nextIds.connection + index),
    from: found.from,
    to: found.to,
    direction: found.direction,
    label: null,
    path: found.path,
    strokeIds: found.strokes.map((stroke) => stroke.id),
  }));
  // In the order of the document's connections, which is the order they were found in.
  const amendments: ConnectionAmendment[] = links.amendments.map((found) => {
    const before = document.connections.find((connection) => connection.id === found.id)!;
    return { before, after: amend(before, found) };
  });

  // What is left over and runs along the outline of one of the new shapes was drawn to go
  // over that outline again, and becomes one of the node's strokes. A stroke with a part
  // already (in a connection, as an arrowhead, or in an outline that was not accepted) keeps it.
  const spoken = new Set([
    ...candidates.flatMap((candidate) => candidate.strokes.map((stroke) => stroke.id)),
    ...connections.flatMap((connection) => connection.strokeIds),
    ...links.amendments.flatMap((found) => found.strokes.map((stroke) => stroke.id)),
  ]);
  const retraced = findRetraced(
    open.filter((stroke) => !spoken.has(stroke.id)),
    accepted,
  );
  const nodes: DiagramNode[] = outlined.map((node, index) => ({
    ...node,
    strokeIds: [...accepted[index]!.strokes, ...retraced[index]!]
      .sort((a, b) => orderOf.get(a.id)! - orderOf.get(b.id)!)
      .map((stroke) => stroke.id),
  }));
  const inShapes = new Set(nodes.flatMap((node) => node.strokeIds));

  if (nodes.length === 0 && connections.length === 0 && amendments.length === 0) {
    return null;
  }
  const converted = new Set([
    ...inShapes,
    ...connections.flatMap((connection) => connection.strokeIds),
    ...links.amendments.flatMap((found) => found.strokes.map((stroke) => stroke.id)),
  ]);
  return {
    kind: 'convert',
    conversion: {
      id: formatId('conversion', document.nextIds.conversion),
      strokeIds: eligible.filter((stroke) => converted.has(stroke.id)).map((stroke) => stroke.id),
      nodeIds: nodes.map((node) => node.id),
      connectionIds: connections.map((connection) => connection.id),
      amendedConnectionIds: amendments.map((amendment) => amendment.before.id),
    },
    nodes,
    connections,
    amendments,
  };
}
