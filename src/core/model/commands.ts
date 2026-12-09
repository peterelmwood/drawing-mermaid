import {
  convertedStrokeIds,
  findElement,
  isValidLabel,
  strokeProblem,
  validateDocument,
} from './document';
import { structuralEqual } from './equal';
import { formatId } from './ids';
import { fail, ok } from './result';
import type {
  AddStrokeCommand,
  Command,
  Connection,
  ConnectionAmendment,
  ConvertCommand,
  DiagramDocument,
  Result,
  SetLabelCommand,
} from './types';

// Every change to a document is a command with a pure `apply` and a pure `revert`
// (data-model.md, Command). Both are total: when a command's preconditions are not met they
// return the reason, never a damaged document.

function applyAddStroke(
  document: DiagramDocument,
  command: AddStrokeCommand,
): Result<DiagramDocument> {
  const { stroke } = command;
  if (stroke.id !== formatId('stroke', document.nextIds.stroke)) {
    return fail(`stroke ${stroke.id} is not the next stroke`);
  }
  const problem = strokeProblem(stroke);
  if (problem !== null) {
    return fail(problem);
  }
  return ok({
    ...document,
    strokes: [...document.strokes, stroke],
    nextIds: { ...document.nextIds, stroke: document.nextIds.stroke + 1 },
  });
}

function revertAddStroke(
  document: DiagramDocument,
  command: AddStrokeCommand,
): Result<DiagramDocument> {
  const { stroke } = command;
  const last = document.strokes.at(-1);
  if (last?.id !== stroke.id || !structuralEqual(last.points, stroke.points)) {
    return fail(`stroke ${stroke.id} is not the most recent stroke`);
  }
  if (convertedStrokeIds(document).has(stroke.id)) {
    return fail(`stroke ${stroke.id} is converted`);
  }
  return ok({
    ...document,
    strokes: document.strokes.slice(0, -1),
    nextIds: { ...document.nextIds, stroke: document.nextIds.stroke - 1 },
  });
}

/**
 * Why an amendment is not one that a late arrowhead can make (data-model.md of 002,
 * ConnectionAmendment, rules 1 to 5), or `null`.
 */
function amendmentProblem({ before, after }: ConnectionAmendment): string | null {
  if (after.id !== before.id || after.label !== before.label) {
    return `an amendment of ${before.id} changes its id or its label`;
  }
  if (
    after.strokeIds.length <= before.strokeIds.length ||
    !before.strokeIds.every((id, i) => after.strokeIds[i] === id)
  ) {
    return `the amendment of ${before.id} does not add strokes after the ones it had`;
  }
  const same = after.from === before.from && after.to === before.to;
  const swapped = after.from === before.to && after.to === before.from;
  if (!same && !swapped) {
    return `the amendment of ${before.id} changes the nodes it joins`;
  }
  if (!structuralEqual(after.path, swapped ? [...before.path].reverse() : before.path)) {
    return `the amendment of ${before.id} changes its path`;
  }
  // Arrowheads are only ever added. The two nodes change places only when a plain line gains
  // its one arrowhead at the end it was drawn from.
  const allowed = swapped
    ? before.direction === 'undirected' && after.direction === 'directed'
    : after.direction === 'bidirectional' ||
      (after.direction === 'directed' && before.direction !== 'bidirectional');
  if (!allowed) {
    return `the amendment of ${before.id} is not one that adding arrowheads can make`;
  }
  return null;
}

/** The connections with each amended one replaced, in place, by the given side of its amendment. */
function withAmendments(
  connections: readonly Connection[],
  amendments: readonly ConnectionAmendment[],
  side: 'before' | 'after',
): Connection[] {
  const replacement = new Map(amendments.map((amendment) => [amendment[side].id, amendment[side]]));
  return connections.map((link) => replacement.get(link.id) ?? link);
}

/** Whether each amendment's given side is, field for field, the connection now in the document. */
function amendmentsMatch(
  document: DiagramDocument,
  amendments: readonly ConnectionAmendment[],
  side: 'before' | 'after',
): boolean {
  return amendments.every((amendment) =>
    structuralEqual(
      document.connections.find((link) => link.id === amendment[side].id),
      amendment[side],
    ),
  );
}

function applyConvert(document: DiagramDocument, command: ConvertCommand): Result<DiagramDocument> {
  const { conversion, nodes, connections, amendments } = command;
  const { nextIds } = document;
  if (conversion.id !== formatId('conversion', nextIds.conversion)) {
    return fail(`conversion ${conversion.id} is not the next conversion`);
  }
  if (
    !nodes.every((node, i) => node.id === formatId('node', nextIds.node + i)) ||
    !connections.every((link, i) => link.id === formatId('connection', nextIds.connection + i))
  ) {
    return fail(`conversion ${conversion.id} does not use the next element ids`);
  }
  if (
    !structuralEqual(
      conversion.nodeIds,
      nodes.map((node) => node.id),
    ) ||
    !structuralEqual(
      conversion.connectionIds,
      connections.map((link) => link.id),
    )
  ) {
    return fail(`conversion ${conversion.id} does not list its elements`);
  }
  if (
    !structuralEqual(
      conversion.amendedConnectionIds,
      amendments.map((amendment) => amendment.before.id),
    )
  ) {
    return fail(`conversion ${conversion.id} does not list the connections it amends`);
  }
  if (!amendmentsMatch(document, amendments, 'before')) {
    return fail(`a connection that conversion ${conversion.id} amends is not as it expects`);
  }
  for (const amendment of amendments) {
    const problem = amendmentProblem(amendment);
    if (problem !== null) {
      return fail(problem);
    }
  }
  const converting = new Set(conversion.strokeIds);
  return validateDocument({
    strokes: document.strokes.map((stroke) =>
      stroke.held && converting.has(stroke.id) ? { ...stroke, held: false } : stroke,
    ),
    nodes: [...document.nodes, ...nodes],
    connections: [...withAmendments(document.connections, amendments, 'after'), ...connections],
    conversions: [...document.conversions, conversion],
    nextIds: {
      stroke: nextIds.stroke,
      node: nextIds.node + nodes.length,
      connection: nextIds.connection + connections.length,
      conversion: nextIds.conversion + 1,
    },
  });
}

function tail<T>(items: readonly T[], count: number): readonly T[] {
  return count === 0 ? [] : items.slice(-count);
}

function revertConvert(
  document: DiagramDocument,
  command: ConvertCommand,
): Result<DiagramDocument> {
  const { conversion, nodes, connections, amendments } = command;
  if (!structuralEqual(document.conversions.at(-1), conversion)) {
    return fail(`conversion ${conversion.id} is not the most recent conversion`);
  }
  if (
    !structuralEqual(tail(document.nodes, nodes.length), nodes) ||
    !structuralEqual(tail(document.connections, connections.length), connections)
  ) {
    return fail(`the elements of conversion ${conversion.id} have changed`);
  }
  if (!amendmentsMatch(document, amendments, 'after')) {
    return fail(`a connection that conversion ${conversion.id} amended has changed`);
  }
  const reverting = new Set(conversion.strokeIds);
  return ok({
    strokes: document.strokes.map((stroke) =>
      reverting.has(stroke.id) ? { ...stroke, held: true } : stroke,
    ),
    nodes: document.nodes.slice(0, document.nodes.length - nodes.length),
    connections: withAmendments(
      document.connections.slice(0, document.connections.length - connections.length),
      amendments,
      'before',
    ),
    conversions: document.conversions.slice(0, -1),
    nextIds: {
      stroke: document.nextIds.stroke,
      node: document.nextIds.node - nodes.length,
      connection: document.nextIds.connection - connections.length,
      conversion: document.nextIds.conversion - 1,
    },
  });
}

function changeLabel(
  document: DiagramDocument,
  elementId: string,
  from: string | null,
  to: string | null,
): Result<DiagramDocument> {
  const found = findElement(document, elementId);
  if (found === null) {
    return fail(`element ${elementId} does not exist`);
  }
  if (from === to) {
    return fail(`the label of ${elementId} would not change`);
  }
  if (found.element.label !== from) {
    return fail(`the label of ${elementId} is not the expected one`);
  }
  if (!isValidLabel(to)) {
    return fail(`the new label of ${elementId} is not valid`);
  }
  if (found.kind === 'node') {
    return ok({
      ...document,
      nodes: document.nodes.map((node) => (node.id === elementId ? { ...node, label: to } : node)),
    });
  }
  return ok({
    ...document,
    connections: document.connections.map((link) =>
      link.id === elementId ? { ...link, label: to } : link,
    ),
  });
}

function applySetLabel(document: DiagramDocument, command: SetLabelCommand) {
  return changeLabel(document, command.elementId, command.before, command.after);
}

function revertSetLabel(document: DiagramDocument, command: SetLabelCommand) {
  return changeLabel(document, command.elementId, command.after, command.before);
}

/** The document after the command, or the reason the command cannot be applied to it. */
export function applyCommand(document: DiagramDocument, command: Command): Result<DiagramDocument> {
  switch (command.kind) {
    case 'addStroke':
      return applyAddStroke(document, command);
    case 'convert':
      return applyConvert(document, command);
    case 'setLabel':
      return applySetLabel(document, command);
  }
}

/**
 * The document as it was before the command, or the reason the command cannot be reverted.
 * Reverting a conversion gives back the sketch, with that conversion's strokes held so they
 * are not converted again (FR-030, FR-034), and puts each connection it amended back as it was
 * (002 FR-054).
 */
export function revertCommand(
  document: DiagramDocument,
  command: Command,
): Result<DiagramDocument> {
  switch (command.kind) {
    case 'addStroke':
      return revertAddStroke(document, command);
    case 'convert':
      return revertConvert(document, command);
    case 'setLabel':
      return revertSetLabel(document, command);
  }
}
