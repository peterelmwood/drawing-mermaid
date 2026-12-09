// Small helpers for building model values in tests.

import type { Bounds, Vec } from '../../src/core/geometry';
import {
  emptyState,
  formatId,
  perform,
  type Command,
  type Connection,
  type ConnectionDirection,
  type Conversion,
  type ConvertCommand,
  type DiagramDocument,
  type DiagramNode,
  type EditState,
  type NodeShape,
  type Point,
  type Result,
  type Stroke,
} from '../../src/core/model';
import type { RawStroke } from './sketch';

/** The value of a successful result; throws with the error otherwise. */
export function unwrap<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`expected success but got: ${result.error}`);
  }
  return result.value;
}

/** The error of a failed result; throws when it succeeded. */
export function errorOf(result: Result<unknown>): string {
  if (result.ok) {
    throw new Error('expected a failure but the operation succeeded');
  }
  return result.error;
}

/** Points from coordinate pairs, 10 ms apart. */
export function pts(...coords: readonly (readonly [number, number])[]): Point[] {
  return coords.map(([x, y], i) => ({ x, y, t: i * 10 }));
}

/** Adds timing to bare positions. */
export function timed(points: readonly Vec[]): Point[] {
  return points.map((p, i) => ({ x: p.x, y: p.y, t: i * 10 }));
}

export function stroke(number: number, points: readonly Point[], held = false): Stroke {
  return { id: formatId('stroke', number), points, held };
}

export function node(
  number: number,
  shape: NodeShape,
  bounds: Bounds,
  strokeNumbers: readonly number[],
  label: string | null = null,
): DiagramNode {
  return {
    id: formatId('node', number),
    shape,
    bounds,
    label,
    strokeIds: strokeNumbers.map((n) => formatId('stroke', n)),
  };
}

export function connection(
  number: number,
  from: number,
  to: number,
  direction: ConnectionDirection,
  strokeNumbers: readonly number[],
  path: readonly Vec[] = [
    { x: 0, y: 0 },
    { x: 10, y: 10 },
  ],
  label: string | null = null,
): Connection {
  return {
    id: formatId('connection', number),
    from: formatId('node', from),
    to: formatId('node', to),
    direction,
    label,
    path,
    strokeIds: strokeNumbers.map((n) => formatId('stroke', n)),
  };
}

export function conversion(
  number: number,
  strokeNumbers: readonly number[],
  nodeNumbers: readonly number[],
  connectionNumbers: readonly number[] = [],
  amendedConnectionNumbers: readonly number[] = [],
): Conversion {
  return {
    id: formatId('conversion', number),
    strokeIds: strokeNumbers.map((n) => formatId('stroke', n)),
    nodeIds: nodeNumbers.map((n) => formatId('node', n)),
    connectionIds: connectionNumbers.map((n) => formatId('connection', n)),
    amendedConnectionIds: amendedConnectionNumbers.map((n) => formatId('connection', n)),
  };
}

export function box(x: number, y: number, width: number, height: number): Bounds {
  return { x, y, width, height };
}

/** Performs commands in order, throwing if any is refused. */
export function performAll(state: EditState, commands: readonly Command[]): EditState {
  return commands.reduce((current, command) => unwrap(perform(current, command)), state);
}

/** A state in which the given raw strokes have been drawn, in order. */
export function drawn(strokes: readonly RawStroke[], from: EditState = emptyState()): EditState {
  return strokes.reduce<EditState>(
    (state, points) =>
      unwrap(
        perform(state, {
          kind: 'addStroke',
          stroke: { id: formatId('stroke', state.document.nextIds.stroke), points, held: false },
        }),
      ),
    from,
  );
}

/**
 * A small valid document used across tests: two nodes joined by a directed connection, plus
 * one unconverted stroke.
 *
 *   s1 -> n1 (rectangle), s2 -> n2 (diamond), s3 + s4 -> e1 (n1 to n2), s5 is sketch.
 */
export function sampleDocument(): DiagramDocument {
  const line = pts([0, 0], [10, 0], [10, 10]);
  return {
    strokes: [1, 2, 3, 4, 5].map((n) => stroke(n, line)),
    nodes: [
      node(1, 'rectangle', box(0, 0, 100, 50), [1]),
      node(2, 'diamond', box(0, 200, 100, 80), [2]),
    ],
    connections: [
      connection(
        1,
        1,
        2,
        'directed',
        [3, 4],
        [
          { x: 50, y: 50 },
          { x: 50, y: 200 },
        ],
      ),
    ],
    conversions: [conversion(1, [1, 2], [1, 2]), conversion(2, [3, 4], [], [1])],
    nextIds: { stroke: 6, node: 3, connection: 2, conversion: 3 },
  };
}

/** The history that produces `sampleDocument()`. */
export function sampleState(): EditState {
  const document = sampleDocument();
  const [s1, s2, s3, s4, s5] = document.strokes as [Stroke, Stroke, Stroke, Stroke, Stroke];
  return performAll(emptyState(), [
    { kind: 'addStroke', stroke: s1 },
    { kind: 'addStroke', stroke: s2 },
    {
      kind: 'convert',
      conversion: document.conversions[0]!,
      nodes: document.nodes,
      connections: [],
      amendments: [],
    },
    { kind: 'addStroke', stroke: s3 },
    { kind: 'addStroke', stroke: s4 },
    {
      kind: 'convert',
      conversion: document.conversions[1]!,
      nodes: [],
      connections: document.connections,
      amendments: [],
    },
    { kind: 'addStroke', stroke: s5 },
  ]);
}

/**
 * The conversion c3 in which the loose stroke s5 of `sampleState()` joins connection e1 as a
 * late arrowhead at the end it starts from: e1 goes from directed to bidirectional.
 */
export function sampleAmendment(): ConvertCommand {
  const before = sampleDocument().connections[0]!;
  return {
    kind: 'convert',
    conversion: conversion(3, [5], [], [], [1]),
    nodes: [],
    connections: [],
    amendments: [
      {
        before,
        after: { ...before, direction: 'bidirectional', strokeIds: [...before.strokeIds, 's5'] },
      },
    ],
  };
}
