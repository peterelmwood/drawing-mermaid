import { formatId, idNumber, type IdKind } from './ids';
import { fail, ok } from './result';
import type {
  Connection,
  DiagramDocument,
  DiagramNode,
  NodeShape,
  ConnectionDirection,
  Result,
  Stroke,
} from './types';

/** The longest label a node or connection can carry (data-model.md `Node.label`). */
export const MAX_LABEL_LENGTH = 100;

const SHAPES: readonly NodeShape[] = ['rectangle', 'rounded', 'diamond', 'circle'];
const DIRECTIONS: readonly ConnectionDirection[] = ['directed', 'bidirectional', 'undirected'];
// Control characters (line breaks and tabs included) and the Unicode line and paragraph separators.
const NOT_SINGLE_LINE = /[\p{Cc}\p{Zl}\p{Zp}]/u;

/** A document with nothing in it and every counter at 1. */
export function emptyDocument(): DiagramDocument {
  return {
    strokes: [],
    nodes: [],
    connections: [],
    conversions: [],
    nextIds: { stroke: 1, node: 1, connection: 1, conversion: 1 },
  };
}

/** Whether a label meets the field rules: `null`, or 1 to 100 characters on one line, trimmed. */
export function isValidLabel(label: string | null): boolean {
  if (label === null) {
    return true;
  }
  return (
    label.length >= 1 &&
    label.length <= MAX_LABEL_LENGTH &&
    label === label.trim() &&
    !NOT_SINGLE_LINE.test(label)
  );
}

/** The ids of every stroke that some element was converted from. */
export function convertedStrokeIds(document: DiagramDocument): Set<string> {
  const ids = new Set<string>();
  for (const node of document.nodes) {
    for (const id of node.strokeIds) ids.add(id);
  }
  for (const connection of document.connections) {
    for (const id of connection.strokeIds) ids.add(id);
  }
  return ids;
}

/** The strokes that a conversion may consider: not converted and not held, in drawing order. */
export function eligibleStrokes(document: DiagramDocument): Stroke[] {
  const converted = convertedStrokeIds(document);
  return document.strokes.filter((stroke) => !stroke.held && !converted.has(stroke.id));
}

/** The strokes shown as ink: every stroke that is not converted, in drawing order. */
export function sketchStrokes(document: DiagramDocument): Stroke[] {
  const converted = convertedStrokeIds(document);
  return document.strokes.filter((stroke) => !converted.has(stroke.id));
}

export type ElementRef =
  | { readonly kind: 'node'; readonly element: DiagramNode }
  | { readonly kind: 'connection'; readonly element: Connection };

/** The node or connection with the given id, or `null`. */
export function findElement(document: DiagramDocument, id: string): ElementRef | null {
  const node = document.nodes.find((candidate) => candidate.id === id);
  if (node !== undefined) {
    return { kind: 'node', element: node };
  }
  const connection = document.connections.find((candidate) => candidate.id === id);
  if (connection !== undefined) {
    return { kind: 'connection', element: connection };
  }
  return null;
}

/** The reason a stroke breaks its field rules, or `null` when it is valid. */
export function strokeProblem(stroke: Stroke): string | null {
  if (stroke.points.length < 2) {
    return `stroke ${stroke.id} has fewer than 2 points`;
  }
  let previousTime = 0;
  for (const point of stroke.points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      return `stroke ${stroke.id} has a point that is not finite`;
    }
    if (!Number.isFinite(point.t) || point.t < previousTime) {
      return `stroke ${stroke.id} has a time that is negative or goes backwards`;
    }
    previousTime = point.t;
  }
  return null;
}

function sequenceProblem(
  items: readonly { readonly id: string }[],
  kind: IdKind,
  next: number,
): string | null {
  let previous = 0;
  for (const item of items) {
    const number = idNumber(item.id, kind);
    if (number === null) {
      return `"${item.id}" is not a ${kind} id`;
    }
    if (number <= previous) {
      return `${kind} ids are not unique and increasing at ${item.id}`;
    }
    previous = number;
  }
  if (!Number.isSafeInteger(next) || next <= previous) {
    return `the next ${kind} number is not greater than every used ${kind} number`;
  }
  return null;
}

function nodeProblem(node: DiagramNode): string | null {
  if (!SHAPES.includes(node.shape)) {
    return `node ${node.id} has an unknown shape`;
  }
  const { x, y, width, height } = node.bounds;
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
    return `node ${node.id} has invalid bounds`;
  }
  if (!isValidLabel(node.label)) {
    return `node ${node.id} has an invalid label`;
  }
  if (node.strokeIds.length < 1) {
    return `node ${node.id} has no strokes`;
  }
  return null;
}

function connectionProblem(connection: Connection, nodeIds: ReadonlySet<string>): string | null {
  if (!DIRECTIONS.includes(connection.direction)) {
    return `connection ${connection.id} has an unknown direction`;
  }
  if (!nodeIds.has(connection.from) || !nodeIds.has(connection.to)) {
    return `connection ${connection.id} refers to a node that does not exist`;
  }
  if (connection.from === connection.to) {
    return `connection ${connection.id} joins a node to itself`;
  }
  if (!isValidLabel(connection.label)) {
    return `connection ${connection.id} has an invalid label`;
  }
  if (
    connection.path.length < 2 ||
    !connection.path.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
  ) {
    return `connection ${connection.id} has an invalid path`;
  }
  if (connection.strokeIds.length < 1) {
    return `connection ${connection.id} has no strokes`;
  }
  return null;
}

/** True when `a` lists every member of `b` exactly once and nothing else. */
function sameMembers(a: readonly string[], b: ReadonlySet<string>): boolean {
  return a.length === b.size && new Set(a).size === b.size && a.every((item) => b.has(item));
}

function firstProblem(document: DiagramDocument): string | null {
  const { strokes, nodes, connections, conversions, nextIds } = document;

  const sequence =
    sequenceProblem(strokes, 'stroke', nextIds.stroke) ??
    sequenceProblem(nodes, 'node', nextIds.node) ??
    sequenceProblem(connections, 'connection', nextIds.connection) ??
    sequenceProblem(conversions, 'conversion', nextIds.conversion);
  if (sequence !== null) {
    return sequence;
  }

  const strokeById = new Map<string, Stroke>();
  for (const stroke of strokes) {
    const problem = strokeProblem(stroke);
    if (problem !== null) {
      return problem;
    }
    strokeById.set(stroke.id, stroke);
  }

  const nodeIds = new Set(nodes.map((node) => node.id));
  const elements: (DiagramNode | Connection)[] = [];
  for (const node of nodes) {
    const problem = nodeProblem(node);
    if (problem !== null) {
      return problem;
    }
    elements.push(node);
  }
  for (const connection of connections) {
    const problem = connectionProblem(connection, nodeIds);
    if (problem !== null) {
      return problem;
    }
    elements.push(connection);
  }

  const used = new Set<string>();
  for (const element of elements) {
    for (const strokeId of element.strokeIds) {
      const stroke = strokeById.get(strokeId);
      if (stroke === undefined) {
        return `${element.id} refers to a stroke that does not exist`;
      }
      if (stroke.held) {
        return `${element.id} uses the held stroke ${strokeId}`;
      }
      if (used.has(strokeId)) {
        return `stroke ${strokeId} belongs to more than one element`;
      }
      used.add(strokeId);
    }
  }

  const elementById = new Map(elements.map((element) => [element.id, element]));
  const recorded = new Set<string>();
  for (const conversion of conversions) {
    const elementIds = [...conversion.nodeIds, ...conversion.connectionIds];
    if (elementIds.length < 1) {
      return `conversion ${conversion.id} created no elements`;
    }
    const expectedStrokes = new Set<string>();
    for (const [index, elementId] of elementIds.entries()) {
      const element = elementById.get(elementId);
      const expectedKind: IdKind = index < conversion.nodeIds.length ? 'node' : 'connection';
      if (element === undefined || idNumber(elementId, expectedKind) === null) {
        return `conversion ${conversion.id} refers to an element that does not exist`;
      }
      if (recorded.has(elementId)) {
        return `${elementId} appears in more than one conversion`;
      }
      recorded.add(elementId);
      for (const strokeId of element.strokeIds) expectedStrokes.add(strokeId);
    }
    if (!sameMembers(conversion.strokeIds, expectedStrokes)) {
      return `conversion ${conversion.id} does not list exactly the strokes of its elements`;
    }
  }
  for (const element of elements) {
    if (!recorded.has(element.id)) {
      return `${element.id} does not appear in any conversion`;
    }
  }
  return null;
}

/**
 * Checks every invariant of the data model (ids, references, one element per stroke, one
 * conversion per element, held strokes, self-links, counters) and every field rule.
 */
export function validateDocument(document: DiagramDocument): Result<DiagramDocument> {
  const problem = firstProblem(document);
  return problem === null ? ok(document) : fail(problem);
}

/** The id the next stroke will receive. */
export function nextStrokeId(document: DiagramDocument): string {
  return formatId('stroke', document.nextIds.stroke);
}
