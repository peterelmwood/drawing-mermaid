// fast-check generators for valid editing sessions.
//
// A session is generated as a list of abstract steps (draw a stroke, convert some strokes,
// label an element, undo, redo) that is then run against the model. A conversion can create
// nodes (hexagons among them) and connections, and can amend connections that already exist
// with late arrowheads (specs/002-recognition-gaps/data-model.md). A step that does not
// apply to the state it meets (an undo with nothing to undo, a conversion with no eligible
// stroke) is skipped, so every list of steps gives a valid session and shrinking a failing
// case stays meaningful.

import * as fc from 'fast-check';
import { boundsOf, center, grow } from '../../src/core/geometry';
import {
  eligibleStrokes,
  emptyState,
  findElement,
  formatId,
  perform,
  redo,
  undo,
  type Command,
  type Connection,
  type ConnectionAmendment,
  type ConnectionDirection,
  type DiagramNode,
  type EditState,
  type NodeShape,
  type Point,
} from '../../src/core/model';
import { normalizeLabel } from '../../src/core/session';
import { unwrap } from './builders';

export type Step =
  | { readonly kind: 'stroke'; readonly points: readonly Point[] }
  | {
      readonly kind: 'convert';
      /** How many of the eligible strokes are converted (at least one, at most all). */
      readonly amount: number;
      /** What each converted stroke becomes, cycled over the strokes. */
      readonly roles: readonly Role[];
    }
  | { readonly kind: 'label'; readonly pick: number; readonly label: string | null }
  | { readonly kind: 'undo' }
  | { readonly kind: 'redo' };

export type Role =
  | { readonly kind: 'node'; readonly shape: NodeShape }
  | {
      readonly kind: 'link';
      readonly direction: ConnectionDirection;
      readonly from: number;
      readonly to: number;
    }
  | {
      /** A late arrowhead on a connection that already exists; a node when there is none. */
      readonly kind: 'head';
      readonly pick: number;
      readonly atFrom: boolean;
    };

// Adding zero turns the negative zero that fast-check likes to try into plain zero: a file
// cannot tell the two apart, and no pointer position is ever negative zero.
const coordinate = fc
  .double({ min: -2000, max: 4000, noNaN: true, noDefaultInfinity: true })
  .map((value) => value + 0);

/** The points of a stroke: at least two, with times that start at or after zero and never go back. */
export const strokePoints: fc.Arbitrary<Point[]> = fc
  .array(fc.tuple(coordinate, coordinate, fc.integer({ min: 0, max: 40 })), {
    minLength: 2,
    maxLength: 8,
  })
  .map((samples) => {
    let time = 0;
    return samples.map(([x, y, delay]) => {
      time += delay;
      return { x, y, t: time };
    });
  });

/** Characters that have a meaning in Mermaid text or in HTML, to try the escaping. */
const AWKWARD = [
  '"',
  "'",
  '`',
  '[',
  ']',
  '(',
  ')',
  '{',
  '}',
  '<',
  '>',
  '|',
  '&',
  '#',
  ';',
  ':',
  '%',
  '-',
  '=',
  '~',
  '*',
  '_',
  '\\',
  '/',
  '@',
  '$',
  '^',
  ' ',
  'end',
  'subgraph',
  '-->',
  '&amp;',
  '#35;',
  '%%',
  '<br/>',
  'é',
  '日本',
  '😀',
];

/** A label as the app stores it: `null`, or text that meets the label rules. */
export const label: fc.Arbitrary<string | null> = fc.oneof(
  { weight: 1, arbitrary: fc.constant(null) },
  { weight: 3, arbitrary: fc.string({ maxLength: 40 }).map(normalizeLabel) },
  { weight: 2, arbitrary: fc.string({ unit: 'binary', maxLength: 110 }).map(normalizeLabel) },
  {
    weight: 3,
    arbitrary: fc
      .array(fc.oneof(fc.constantFrom(...AWKWARD), fc.string({ maxLength: 4 })), { maxLength: 12 })
      .map((parts) => normalizeLabel(parts.join(''))),
  },
);

const shape = fc.constantFrom<NodeShape>('rectangle', 'rounded', 'diamond', 'circle', 'hexagon');
const direction = fc.constantFrom<ConnectionDirection>('directed', 'bidirectional', 'undirected');

const role: fc.Arbitrary<Role> = fc.oneof(
  fc.record({ kind: fc.constant('node' as const), shape }),
  fc.record({ kind: fc.constant('link' as const), direction, from: fc.nat(50), to: fc.nat(50) }),
  fc.record({ kind: fc.constant('head' as const), pick: fc.nat(50), atFrom: fc.boolean() }),
);

export function step(options: { readonly history: boolean }): fc.Arbitrary<Step> {
  const choices: fc.WeightedArbitrary<Step>[] = [
    {
      weight: 5,
      arbitrary: fc.record({ kind: fc.constant('stroke' as const), points: strokePoints }),
    },
    {
      weight: 3,
      arbitrary: fc.record({
        kind: fc.constant('convert' as const),
        amount: fc.nat(50),
        roles: fc.array(role, { minLength: 1, maxLength: 6 }),
      }),
    },
    {
      weight: 3,
      arbitrary: fc.record({ kind: fc.constant('label' as const), pick: fc.nat(50), label }),
    },
  ];
  if (options.history) {
    choices.push(
      { weight: 3, arbitrary: fc.constant<Step>({ kind: 'undo' }) },
      { weight: 2, arbitrary: fc.constant<Step>({ kind: 'redo' }) },
    );
  }
  return fc.oneof(...choices);
}

/** A list of steps. Without `history`, no step undoes or redoes. */
export function steps(
  options: { readonly history: boolean; readonly maxLength?: number } = { history: true },
): fc.Arbitrary<Step[]> {
  return fc.array(step(options), { maxLength: options.maxLength ?? 30 });
}

/** Arrowhead strokes that one conversion adds to one existing connection. */
interface LateHeads {
  readonly before: Connection;
  readonly strokeIds: string[];
  atFrom: boolean;
  atTo: boolean;
}

/** The connection once the late arrowheads have joined it. */
function amended({ before, strokeIds, atFrom, atTo }: LateHeads): Connection {
  const headAtFrom = atFrom || before.direction === 'bidirectional';
  const headAtTo = atTo || before.direction !== 'undirected';
  const added = { ...before, strokeIds: [...before.strokeIds, ...strokeIds] };
  if (headAtFrom && headAtTo) {
    return { ...added, direction: 'bidirectional' };
  }
  if (headAtTo) {
    return { ...added, direction: 'directed' };
  }
  // Only a plain line can have its one arrowhead at the end it starts from: it turns round.
  return {
    ...added,
    direction: 'directed',
    from: before.to,
    to: before.from,
    path: [...before.path].reverse(),
  };
}

/** The conversion a `convert` step stands for in this state, or `null` when nothing is eligible. */
function conversionFor(
  state: EditState,
  chosen: Extract<Step, { kind: 'convert' }>,
): Command | null {
  const { document } = state;
  const eligible = eligibleStrokes(document);
  if (eligible.length === 0) {
    return null;
  }
  const strokes = eligible.slice(0, 1 + (chosen.amount % eligible.length));
  const nodes: DiagramNode[] = [];
  const connections: Connection[] = [];
  const late = new Map<string, LateHeads>();
  strokes.forEach((stroke, index) => {
    const wanted = chosen.roles[index % chosen.roles.length]!;
    const known = [...document.nodes, ...nodes];
    if (wanted.kind === 'head' && document.connections.length > 0) {
      const before = document.connections[wanted.pick % document.connections.length]!;
      const heads = late.get(before.id) ?? { before, strokeIds: [], atFrom: false, atTo: false };
      heads.strokeIds.push(stroke.id);
      heads.atFrom ||= wanted.atFrom;
      heads.atTo ||= !wanted.atFrom;
      late.set(before.id, heads);
    } else if (wanted.kind === 'link' && known.length >= 2) {
      const from = known[wanted.from % known.length]!;
      // A different node from `from`, whatever the two picks are.
      const others = known.filter((node) => node.id !== from.id);
      const to = others[wanted.to % others.length]!;
      connections.push({
        id: formatId('connection', document.nextIds.connection + connections.length),
        from: from.id,
        to: to.id,
        direction: wanted.direction,
        label: null,
        path: [center(from.bounds), center(to.bounds)],
        strokeIds: [stroke.id],
      });
    } else {
      nodes.push({
        id: formatId('node', document.nextIds.node + nodes.length),
        shape: wanted.kind === 'node' ? wanted.shape : 'rectangle',
        // Grown, so that the box of a straight stroke still has a width and a height.
        bounds: grow(boundsOf(stroke.points), 10),
        label: null,
        strokeIds: [stroke.id],
      });
    }
  });
  // Amendments are listed in the order of the document's connections.
  const amendments: ConnectionAmendment[] = document.connections.flatMap((before) => {
    const heads = late.get(before.id);
    return heads === undefined ? [] : [{ before, after: amended(heads) }];
  });
  return {
    kind: 'convert',
    conversion: {
      id: formatId('conversion', document.nextIds.conversion),
      strokeIds: strokes.map((stroke) => stroke.id),
      nodeIds: nodes.map((node) => node.id),
      connectionIds: connections.map((connection) => connection.id),
      amendedConnectionIds: amendments.map((amendment) => amendment.before.id),
    },
    nodes,
    connections,
    amendments,
  };
}

function labelCommandFor(
  state: EditState,
  chosen: Extract<Step, { kind: 'label' }>,
): Command | null {
  const { document } = state;
  const ids = [...document.nodes, ...document.connections].map((element) => element.id);
  if (ids.length === 0) {
    return null;
  }
  const elementId = ids[chosen.pick % ids.length]!;
  const before = findElement(document, elementId)!.element.label;
  return before === chosen.label
    ? null
    : { kind: 'setLabel', elementId, before, after: chosen.label };
}

/** What a step did to a state. */
export interface StepOutcome {
  readonly state: EditState;
  /** The command performed, undone or redone; `null` when the step did not apply. */
  readonly command: Command | null;
  readonly action: 'perform' | 'undo' | 'redo' | 'skip';
}

/** Runs one step. A step that does not apply leaves the state as it is. */
export function runStep(state: EditState, chosen: Step): StepOutcome {
  if (chosen.kind === 'undo' || chosen.kind === 'redo') {
    const stack = chosen.kind === 'undo' ? state.history.undo : state.history.redo;
    const command = stack.at(-1);
    if (command === undefined) {
      return { state, command: null, action: 'skip' };
    }
    const next = unwrap(chosen.kind === 'undo' ? undo(state) : redo(state));
    return { state: next, command, action: chosen.kind };
  }
  let command: Command | null;
  switch (chosen.kind) {
    case 'stroke':
      command = {
        kind: 'addStroke',
        stroke: {
          id: formatId('stroke', state.document.nextIds.stroke),
          points: chosen.points,
          held: false,
        },
      };
      break;
    case 'convert':
      command = conversionFor(state, chosen);
      break;
    case 'label':
      command = labelCommandFor(state, chosen);
      break;
  }
  if (command === null) {
    return { state, command: null, action: 'skip' };
  }
  return { state: unwrap(perform(state, command)), command, action: 'perform' };
}

/** The state reached by running the steps from an empty session. */
export function runSteps(chosen: readonly Step[], from: EditState = emptyState()): EditState {
  return chosen.reduce((state, next) => runStep(state, next).state, from);
}

/** A valid session: a document together with the history that produced it. */
export function session(
  options: { readonly history: boolean; readonly maxLength?: number } = { history: true },
): fc.Arbitrary<EditState> {
  return steps(options).map((chosen) => runSteps(chosen));
}
