import { area, boundsOf, center, contains, type Bounds } from '../geometry';
import {
  eligibleStrokes,
  formatId,
  type Connection,
  type ConvertCommand,
  type DiagramDocument,
  type DiagramNode,
  type NodeShape,
  type Stroke,
} from '../model';
import { findConnections, joinsTwoNodes, type NodeBox } from './connections';
import { chainOutlines, type Outline } from './outlines';
import { fitShape, isClosed } from './shape-fit';

/** An outline recognized as a shape, before it is given an id. */
interface Candidate {
  readonly strokes: readonly Stroke[];
  readonly shape: NodeShape;
  readonly bounds: Bounds;
  /** Position of its earliest stroke in drawing order; candidates become nodes in this order. */
  readonly order: number;
}

function toCandidate(outline: Outline, orderOf: ReadonlyMap<string, number>): Candidate | null {
  const outcome = fitShape(outline.points);
  if (!outcome.ok) {
    return null;
  }
  return {
    strokes: outline.strokes,
    shape: outcome.fit.shape,
    bounds: boundsOf(outline.strokes.flatMap((stroke) => stroke.points)),
    order: orderOf.get(outline.strokes[0]!.id)!,
  };
}

/**
 * Whether a shape with the box `outer` is drawn around one with the box `inner`: it covers the
 * other's middle and is not the smaller of the two. (A small shape in the middle of a large
 * one covers the large one's middle as well, but it is inside it, not around it.)
 */
function isAround(outer: Bounds, inner: Bounds): boolean {
  return contains(outer, center(inner)) && area(outer) >= area(inner);
}

/**
 * Looks at every eligible stroke of the document and works out which of them are shapes and
 * which are connections (research R2 to R4). Returns the `convert` command that records the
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
    ...candidates.map((candidate, index) => ({ id: `?${index}`, bounds: candidate.bounds })),
  ];
  const loose = open.filter((stroke) => !joinsTwoNodes(stroke, known));
  for (const outline of chainOutlines(loose)) {
    const candidate = toCandidate(outline, orderOf);
    if (candidate !== null) {
      candidates.push(candidate);
    }
  }
  candidates.sort((a, b) => a.order - b.order);

  // A shape drawn around other shapes is a grouping, not a node (FR-015).
  const accepted = candidates.filter(
    (candidate) =>
      !document.nodes.some((node) => isAround(candidate.bounds, node.bounds)) &&
      !candidates.some((other) => other !== candidate && isAround(candidate.bounds, other.bounds)),
  );

  const nodes: DiagramNode[] = accepted.map((candidate, index) => ({
    id: formatId('node', document.nextIds.node + index),
    shape: candidate.shape,
    bounds: candidate.bounds,
    label: null,
    strokeIds: candidate.strokes.map((stroke) => stroke.id),
  }));

  const inShapes = new Set(nodes.flatMap((node) => node.strokeIds));
  const lines = open.filter((stroke) => !inShapes.has(stroke.id));
  const connections: Connection[] = findConnections(lines, [...document.nodes, ...nodes]).map(
    (found, index) => ({
      id: formatId('connection', document.nextIds.connection + index),
      from: found.from,
      to: found.to,
      direction: found.direction,
      label: null,
      path: found.path,
      strokeIds: found.strokes.map((stroke) => stroke.id),
    }),
  );

  if (nodes.length === 0 && connections.length === 0) {
    return null;
  }
  const converted = new Set([...inShapes, ...connections.flatMap((c) => c.strokeIds)]);
  return {
    kind: 'convert',
    conversion: {
      id: formatId('conversion', document.nextIds.conversion),
      strokeIds: eligible.filter((stroke) => converted.has(stroke.id)).map((stroke) => stroke.id),
      nodeIds: nodes.map((node) => node.id),
      connectionIds: connections.map((connection) => connection.id),
    },
    nodes,
    connections,
  };
}
