import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  convertedStrokeIds,
  emptyDocument,
  revertCommand,
  validateDocument,
  type Command,
  type Connection,
  type ConvertCommand,
  type DiagramDocument,
} from '../../../src/core/model';
import {
  box,
  connection,
  conversion,
  errorOf,
  node,
  pts,
  sampleDocument,
  stroke,
  unwrap,
} from '../../support/builders';

const line = pts([0, 0], [10, 0], [10, 10]);

function addStroke(number: number, held = false): Command {
  return { kind: 'addStroke', stroke: stroke(number, line, held) };
}

/** Two strokes drawn, nothing converted. */
function twoStrokes(): DiagramDocument {
  return unwrap(applyCommand(unwrap(applyCommand(emptyDocument(), addStroke(1))), addStroke(2)));
}

/** Converts s1 into node n1. */
const convertFirst: ConvertCommand = {
  kind: 'convert',
  conversion: conversion(1, [1], [1]),
  nodes: [node(1, 'rectangle', box(0, 0, 10, 10), [1])],
  connections: [],
  amendments: [],
};

describe('addStroke', () => {
  it('appends the stroke and advances the stroke counter only', () => {
    const result = unwrap(applyCommand(emptyDocument(), addStroke(1)));
    expect(result).toEqual({
      ...emptyDocument(),
      strokes: [stroke(1, line)],
      nextIds: { stroke: 2, node: 1, connection: 1, conversion: 1 },
    });
  });

  it('keeps earlier strokes in order', () => {
    expect(twoStrokes().strokes.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(twoStrokes().nextIds.stroke).toBe(3);
  });

  it('refuses a stroke that does not carry the next id', () => {
    expect(errorOf(applyCommand(emptyDocument(), addStroke(2)))).toBe(
      'stroke s2 is not the next stroke',
    );
    expect(errorOf(applyCommand(twoStrokes(), addStroke(2)))).toBe(
      'stroke s2 is not the next stroke',
    );
  });

  it('refuses a stroke that breaks the field rules', () => {
    const tooShort: Command = { kind: 'addStroke', stroke: stroke(1, pts([0, 0])) };
    expect(errorOf(applyCommand(emptyDocument(), tooShort))).toBe(
      'stroke s1 has fewer than 2 points',
    );
  });

  it('can add a stroke that is already held', () => {
    const result = unwrap(applyCommand(emptyDocument(), addStroke(1, true)));
    expect(result.strokes[0]?.held).toBe(true);
  });

  it('is reverted by removing the stroke and restoring the counter', () => {
    const before = unwrap(applyCommand(emptyDocument(), addStroke(1)));
    const after = unwrap(applyCommand(before, addStroke(2)));
    expect(unwrap(revertCommand(after, addStroke(2)))).toEqual(before);
    expect(unwrap(revertCommand(before, addStroke(1)))).toEqual(emptyDocument());
  });

  it('can be reverted whether or not the stroke has since become held', () => {
    const held = unwrap(applyCommand(emptyDocument(), addStroke(1, true)));
    expect(unwrap(revertCommand(held, addStroke(1, false)))).toEqual(emptyDocument());
  });

  it('cannot be reverted unless it is the most recent stroke', () => {
    const message = 'stroke s1 is not the most recent stroke';
    expect(errorOf(revertCommand(twoStrokes(), addStroke(1)))).toBe(message);
    expect(errorOf(revertCommand(emptyDocument(), addStroke(1)))).toBe(message);
  });

  it('cannot be reverted when the points differ from the stroke in the document', () => {
    const other: Command = { kind: 'addStroke', stroke: stroke(2, pts([0, 0], [9, 9])) };
    expect(errorOf(revertCommand(twoStrokes(), other))).toBe(
      'stroke s2 is not the most recent stroke',
    );
  });

  it('cannot be reverted while the stroke is converted', () => {
    const document = unwrap(
      applyCommand(unwrap(applyCommand(emptyDocument(), addStroke(1))), convertFirst),
    );
    expect(errorOf(revertCommand(document, addStroke(1)))).toBe('stroke s1 is converted');
  });
});

describe('convert', () => {
  it('adds the elements and the conversion and advances the counters', () => {
    const result = unwrap(applyCommand(twoStrokes(), convertFirst));
    expect(result).toEqual({
      strokes: twoStrokes().strokes,
      nodes: convertFirst.nodes,
      connections: [],
      conversions: [convertFirst.conversion],
      nextIds: { stroke: 3, node: 2, connection: 1, conversion: 2 },
    });
  });

  it('can add several nodes and connections in one step', () => {
    const state = sampleDocument();
    const base: DiagramDocument = {
      strokes: state.strokes,
      nodes: [],
      connections: [],
      conversions: [],
      nextIds: { stroke: 6, node: 1, connection: 1, conversion: 1 },
    };
    const command: ConvertCommand = {
      kind: 'convert',
      conversion: conversion(1, [1, 2, 3, 4], [1, 2], [1]),
      nodes: state.nodes,
      connections: state.connections,
      amendments: [],
    };
    const result = unwrap(applyCommand(base, command));
    expect(result.nodes).toEqual(state.nodes);
    expect(result.connections).toEqual(state.connections);
    expect(result.nextIds).toEqual({ stroke: 6, node: 3, connection: 2, conversion: 2 });
    expect(validateDocument(result).ok).toBe(true);
  });

  it('refuses a conversion that does not carry the next id', () => {
    const wrong = { ...convertFirst, conversion: conversion(2, [1], [1]) };
    expect(errorOf(applyCommand(twoStrokes(), wrong))).toBe(
      'conversion c2 is not the next conversion',
    );
  });

  it('refuses elements that do not carry the next ids', () => {
    const message = 'conversion c1 does not use the next element ids';
    const wrongNode: ConvertCommand = {
      ...convertFirst,
      conversion: conversion(1, [1], [2]),
      nodes: [node(2, 'rectangle', box(0, 0, 10, 10), [1])],
    };
    expect(errorOf(applyCommand(twoStrokes(), wrongNode))).toBe(message);

    const afterFirst = unwrap(applyCommand(twoStrokes(), convertFirst));
    const withThird = unwrap(applyCommand(afterFirst, addStroke(3)));
    const wrongConnection: ConvertCommand = {
      kind: 'convert',
      conversion: conversion(2, [2, 3], [2], [2]),
      nodes: [node(2, 'circle', box(50, 50, 10, 10), [2])],
      connections: [connection(2, 1, 2, 'directed', [3])],
      amendments: [],
    };
    expect(errorOf(applyCommand(withThird, wrongConnection))).toBe(
      'conversion c2 does not use the next element ids',
    );
  });

  it('refuses a conversion record that does not list its own elements', () => {
    const message = 'conversion c1 does not list its elements';
    const missingNode = { ...convertFirst, conversion: conversion(1, [1], []) };
    expect(errorOf(applyCommand(twoStrokes(), missingNode))).toBe(message);
    const extraConnection = { ...convertFirst, conversion: conversion(1, [1], [1], [1]) };
    expect(errorOf(applyCommand(twoStrokes(), extraConnection))).toBe(message);
  });

  it('refuses a conversion that would leave the document invalid', () => {
    const missingStroke: ConvertCommand = {
      kind: 'convert',
      conversion: conversion(1, [9], [1]),
      nodes: [node(1, 'rectangle', box(0, 0, 10, 10), [9])],
      connections: [],
      amendments: [],
    };
    expect(errorOf(applyCommand(twoStrokes(), missingStroke))).toBe(
      'n1 refers to a stroke that does not exist',
    );

    const afterFirst = unwrap(applyCommand(twoStrokes(), convertFirst));
    const reusesStroke: ConvertCommand = {
      kind: 'convert',
      conversion: conversion(2, [1], [2]),
      nodes: [node(2, 'circle', box(0, 0, 10, 10), [1])],
      connections: [],
      amendments: [],
    };
    expect(errorOf(applyCommand(afterFirst, reusesStroke))).toBe(
      'stroke s1 belongs to more than one element',
    );

    const nothing: ConvertCommand = {
      kind: 'convert',
      conversion: conversion(1, [], []),
      nodes: [],
      connections: [],
      amendments: [],
    };
    expect(errorOf(applyCommand(twoStrokes(), nothing))).toBe(
      'conversion c1 created or amended no elements',
    );
  });

  it('is reverted by removing its elements, restoring the counters and holding its strokes', () => {
    const converted = unwrap(applyCommand(twoStrokes(), convertFirst));
    const reverted = unwrap(revertCommand(converted, convertFirst));
    expect(reverted).toEqual({
      ...twoStrokes(),
      strokes: [stroke(1, line, true), stroke(2, line, false)],
    });
  });

  it('clears the hold when it is applied again, giving back exactly the converted document', () => {
    const converted = unwrap(applyCommand(twoStrokes(), convertFirst));
    const reverted = unwrap(revertCommand(converted, convertFirst));
    expect(unwrap(applyCommand(reverted, convertFirst))).toEqual(converted);
  });

  it('leaves the hold on strokes that the conversion does not use', () => {
    const base: DiagramDocument = {
      ...twoStrokes(),
      strokes: [stroke(1, line, true), stroke(2, line, true)],
    };
    const result = unwrap(applyCommand(base, convertFirst));
    expect(result.strokes.map((s) => s.held)).toEqual([false, true]);
  });

  it('reverts only the last elements when earlier ones exist', () => {
    const document = sampleDocument();
    const second: ConvertCommand = {
      kind: 'convert',
      conversion: document.conversions[1]!,
      nodes: [],
      connections: document.connections,
      amendments: [],
    };
    const reverted = unwrap(revertCommand(document, second));
    expect(reverted.nodes).toEqual(document.nodes);
    expect(reverted.connections).toEqual([]);
    expect(reverted.conversions).toEqual([document.conversions[0]]);
    expect(reverted.nextIds).toEqual({ stroke: 6, node: 3, connection: 1, conversion: 2 });
    expect(reverted.strokes.map((s) => s.held)).toEqual([false, false, true, true, false]);
  });

  it('cannot be reverted unless it is the most recent conversion', () => {
    const document = sampleDocument();
    const first: ConvertCommand = {
      kind: 'convert',
      conversion: document.conversions[0]!,
      nodes: document.nodes,
      connections: [],
      amendments: [],
    };
    expect(errorOf(revertCommand(document, first))).toBe(
      'conversion c1 is not the most recent conversion',
    );
    expect(errorOf(revertCommand(twoStrokes(), convertFirst))).toBe(
      'conversion c1 is not the most recent conversion',
    );
  });

  it('cannot be reverted when its elements no longer match the document', () => {
    const converted = unwrap(applyCommand(twoStrokes(), convertFirst));
    const relabelled = unwrap(
      applyCommand(converted, { kind: 'setLabel', elementId: 'n1', before: null, after: 'A' }),
    );
    expect(errorOf(revertCommand(relabelled, convertFirst))).toBe(
      'the elements of conversion c1 have changed',
    );

    const document = sampleDocument();
    const changedConnection: ConvertCommand = {
      kind: 'convert',
      conversion: document.conversions[1]!,
      nodes: [],
      connections: [{ ...document.connections[0]!, direction: 'undirected' }],
      amendments: [],
    };
    expect(errorOf(revertCommand(document, changedConnection))).toBe(
      'the elements of conversion c2 have changed',
    );
  });
});

describe('setLabel', () => {
  const labelled = (
    after: string | null,
    before: string | null = null,
    elementId = 'n1',
  ): Command => ({
    kind: 'setLabel',
    elementId,
    before,
    after,
  });

  it('sets the label of a node and changes nothing else', () => {
    const document = sampleDocument();
    const result = unwrap(applyCommand(document, labelled('Start')));
    expect(result.nodes[0]?.label).toBe('Start');
    expect(result.nodes[1]).toEqual(document.nodes[1]);
    expect({ ...result, nodes: document.nodes }).toEqual(document);
  });

  it('sets the label of a connection and changes nothing else', () => {
    const document = sampleDocument();
    const result = unwrap(applyCommand(document, labelled('yes', null, 'e1')));
    expect(result.connections[0]?.label).toBe('yes');
    expect({ ...result, connections: document.connections }).toEqual(document);
  });

  it('leaves the other connections as they are', () => {
    const sample = sampleDocument();
    const document: DiagramDocument = {
      ...sample,
      connections: [...sample.connections, connection(2, 2, 1, 'undirected', [5])],
      conversions: [...sample.conversions, conversion(3, [5], [], [2])],
      nextIds: { ...sample.nextIds, connection: 3, conversion: 4 },
    };
    expect(validateDocument(document)).toEqual({ ok: true, value: document });
    const result = unwrap(applyCommand(document, labelled('back', null, 'e2')));
    expect(result.connections.map((link) => link.label)).toEqual([null, 'back']);
  });

  it('can change and remove a label', () => {
    const named = unwrap(applyCommand(sampleDocument(), labelled('A')));
    const renamed = unwrap(applyCommand(named, labelled('B', 'A')));
    expect(renamed.nodes[0]?.label).toBe('B');
    const cleared = unwrap(applyCommand(renamed, labelled(null, 'B')));
    expect(cleared.nodes[0]?.label).toBeNull();
  });

  it('is reverted by putting the previous label back', () => {
    const document = sampleDocument();
    const named = unwrap(applyCommand(document, labelled('A')));
    expect(unwrap(revertCommand(named, labelled('A')))).toEqual(document);
  });

  it('refuses an element that does not exist', () => {
    expect(errorOf(applyCommand(sampleDocument(), labelled('A', null, 'n9')))).toBe(
      'element n9 does not exist',
    );
  });

  it('refuses a change that changes nothing', () => {
    expect(errorOf(applyCommand(sampleDocument(), labelled(null)))).toBe(
      'the label of n1 would not change',
    );
  });

  it('refuses when the current label is not the expected one', () => {
    const message = 'the label of n1 is not the expected one';
    expect(errorOf(applyCommand(sampleDocument(), labelled('B', 'A')))).toBe(message);
    expect(errorOf(revertCommand(sampleDocument(), labelled('A')))).toBe(message);
  });

  it('refuses an invalid label', () => {
    expect(errorOf(applyCommand(sampleDocument(), labelled('')))).toBe(
      'the new label of n1 is not valid',
    );
    expect(errorOf(applyCommand(sampleDocument(), labelled('x'.repeat(101))))).toBe(
      'the new label of n1 is not valid',
    );
  });
});

// specs/002-recognition-gaps/data-model.md: a conversion can amend connections that exist.
describe('convert with amendments', () => {
  const path = [
    { x: 50, y: 50 },
    { x: 60, y: 120 },
    { x: 50, y: 200 },
  ];
  const reversedPath = [...path].reverse();

  /** Nodes n1 and n2 (s1, s2), a connection e1 of the given direction (s3), and loose strokes s4 and s5. */
  function linked(direction: Connection['direction'], label: string | null = null) {
    const before = connection(1, 1, 2, direction, [3], path, label);
    const document: DiagramDocument = {
      strokes: [1, 2, 3, 4, 5].map((n) => stroke(n, line)),
      nodes: [
        node(1, 'rectangle', box(0, 0, 100, 50), [1]),
        node(2, 'hexagon', box(0, 200, 100, 80), [2]),
      ],
      connections: [before],
      conversions: [conversion(1, [1, 2], [1, 2]), conversion(2, [3], [], [1])],
      nextIds: { stroke: 6, node: 3, connection: 2, conversion: 3 },
    };
    return { document: unwrap(validateDocument(document)), before };
  }

  /** The conversion c3 that turns `before` into `after` with stroke s4. */
  function amending(before: Connection, after: Connection): ConvertCommand {
    return {
      kind: 'convert',
      conversion: conversion(3, [4], [], [], [1]),
      nodes: [],
      connections: [],
      amendments: [{ before, after }],
    };
  }

  const withHead = (before: Connection, change: Partial<Connection> = {}): Connection => ({
    ...before,
    strokeIds: [...before.strokeIds, 's4'],
    ...change,
  });

  it('replaces the amended connection in place and records the conversion', () => {
    const { document, before } = linked('undirected', 'yes');
    const after = withHead(before, { direction: 'directed' });
    const result = unwrap(applyCommand(document, amending(before, after)));
    expect(result.connections).toEqual([after]);
    expect(result.conversions).toEqual([...document.conversions, conversion(3, [4], [], [], [1])]);
    expect(result.nodes).toEqual(document.nodes);
    expect(result.strokes).toEqual(document.strokes);
    expect(result.nextIds).toEqual({ stroke: 6, node: 3, connection: 2, conversion: 4 });
    expect(convertedStrokeIds(result).has('s4')).toBe(true);
  });

  it('keeps every connection in its position when one in the middle is amended', () => {
    const { document, before } = linked('undirected');
    const second = connection(2, 2, 1, 'directed', [5], path);
    const two: DiagramDocument = {
      ...document,
      strokes: [...document.strokes, stroke(6, line), stroke(7, line)],
      connections: [before, second, connection(3, 1, 2, 'undirected', [6], path)],
      conversions: [...document.conversions, conversion(3, [5, 6], [], [2, 3])],
      nextIds: { stroke: 8, node: 3, connection: 4, conversion: 4 },
    };
    const after: Connection = { ...second, direction: 'bidirectional', strokeIds: ['s5', 's7'] };
    const command: ConvertCommand = {
      kind: 'convert',
      conversion: conversion(4, [7], [], [], [2]),
      nodes: [],
      connections: [],
      amendments: [{ before: second, after }],
    };
    const result = unwrap(applyCommand(two, command));
    expect(result.connections.map((link) => link.id)).toEqual(['e1', 'e2', 'e3']);
    expect(result.connections[0]).toBe(before);
    expect(result.connections[1]).toEqual(after);
    expect(unwrap(revertCommand(result, command)).connections).toEqual(two.connections);
  });

  it.each<[string, Connection['direction'], Partial<Connection>]>([
    ['a plain line gains a head at its far end', 'undirected', { direction: 'directed' }],
    [
      'a plain line gains a head at the end it starts from, and turns round',
      'undirected',
      { direction: 'directed', from: 'n2', to: 'n1', path: reversedPath },
    ],
    ['a plain line gains both heads', 'undirected', { direction: 'bidirectional' }],
    ['an arrow gains a second barb', 'directed', { direction: 'directed' }],
    ['an arrow gains a head at its other end', 'directed', { direction: 'bidirectional' }],
    ['a two-way arrow gains another barb', 'bidirectional', { direction: 'bidirectional' }],
  ])('allows the amendment in which %s', (_name, direction, change) => {
    const { document, before } = linked(direction);
    const after = withHead(before, change);
    expect(unwrap(applyCommand(document, amending(before, after))).connections).toEqual([after]);
  });

  it.each<[string, Connection['direction'], Partial<Connection>, string]>([
    [
      'changes the id',
      'undirected',
      { id: 'e2', direction: 'directed' },
      'an amendment of e1 changes its id or its label',
    ],
    [
      'changes the label',
      'undirected',
      { label: 'x', direction: 'directed' },
      'an amendment of e1 changes its id or its label',
    ],
    [
      'adds no stroke',
      'undirected',
      { strokeIds: ['s3'], direction: 'directed' },
      'the amendment of e1 does not add strokes after the ones it had',
    ],
    [
      'drops a stroke it had',
      'undirected',
      { strokeIds: ['s4'], direction: 'directed' },
      'the amendment of e1 does not add strokes after the ones it had',
    ],
    [
      'puts the new stroke first',
      'undirected',
      { strokeIds: ['s4', 's3'], direction: 'directed' },
      'the amendment of e1 does not add strokes after the ones it had',
    ],
    [
      'joins another node',
      'undirected',
      { to: 'n1', direction: 'directed' },
      'the amendment of e1 changes the nodes it joins',
    ],
    [
      'moves one end only',
      'undirected',
      { from: 'n2', direction: 'directed' },
      'the amendment of e1 changes the nodes it joins',
    ],
    [
      'changes the path',
      'undirected',
      { direction: 'directed', path: reversedPath },
      'the amendment of e1 changes its path',
    ],
    [
      'turns round without reversing the path',
      'undirected',
      { direction: 'directed', from: 'n2', to: 'n1' },
      'the amendment of e1 changes its path',
    ],
    [
      'leaves a plain line plain',
      'undirected',
      {},
      'the amendment of e1 is not one that adding arrowheads can make',
    ],
    [
      'removes the head of an arrow',
      'directed',
      { direction: 'undirected' },
      'the amendment of e1 is not one that adding arrowheads can make',
    ],
    [
      'removes a head of a two-way arrow',
      'bidirectional',
      { direction: 'directed' },
      'the amendment of e1 is not one that adding arrowheads can make',
    ],
    [
      'turns an arrow round',
      'directed',
      { direction: 'directed', from: 'n2', to: 'n1', path: reversedPath },
      'the amendment of e1 is not one that adding arrowheads can make',
    ],
    [
      'turns a plain line round into a two-way arrow',
      'undirected',
      { direction: 'bidirectional', from: 'n2', to: 'n1', path: reversedPath },
      'the amendment of e1 is not one that adding arrowheads can make',
    ],
    [
      'turns a two-way arrow round',
      'bidirectional',
      { direction: 'bidirectional', from: 'n2', to: 'n1', path: reversedPath },
      'the amendment of e1 is not one that adding arrowheads can make',
    ],
  ])('refuses an amendment that %s', (_name, direction, change, message) => {
    const { document, before } = linked(direction);
    const command = amending(before, withHead(before, change));
    expect(errorOf(applyCommand(document, command))).toBe(message);
  });

  it('refuses an amendment that keeps only some of the strokes in their places', () => {
    // e1 has gained s4; the next amendment puts s5 between the two strokes it has.
    const { document, before } = linked('undirected');
    const once = withHead(before, { direction: 'directed' });
    const amended = unwrap(applyCommand(document, amending(before, once)));
    const command: ConvertCommand = {
      kind: 'convert',
      conversion: conversion(4, [5], [], [], [1]),
      nodes: [],
      connections: [],
      amendments: [
        {
          before: once,
          after: { ...once, direction: 'bidirectional', strokeIds: ['s3', 's5', 's4'] },
        },
      ],
    };
    expect(errorOf(applyCommand(amended, command))).toBe(
      'the amendment of e1 does not add strokes after the ones it had',
    );
  });

  it('refuses a conversion that does not list the connections it amends, in order', () => {
    const { document, before } = linked('undirected');
    const command = amending(before, withHead(before, { direction: 'directed' }));
    const message = 'conversion c3 does not list the connections it amends';
    expect(
      errorOf(applyCommand(document, { ...command, conversion: conversion(3, [4], [], [], []) })),
    ).toBe(message);
    expect(errorOf(applyCommand(document, { ...command, amendments: [] }))).toBe(message);
    expect(
      errorOf(applyCommand(document, { ...command, conversion: conversion(3, [4], [], [], [2]) })),
    ).toBe(message);
  });

  it('refuses an amendment whose before is not the connection in the document', () => {
    const { document, before } = linked('undirected');
    const message = 'a connection that conversion c3 amends is not as it expects';
    const stale = { ...before, label: 'old' };
    expect(
      errorOf(applyCommand(document, amending(stale, withHead(stale, { direction: 'directed' })))),
    ).toBe(message);
    const missing = connection(2, 1, 2, 'undirected', [3], path);
    expect(
      errorOf(
        applyCommand(document, {
          ...amending(missing, withHead(missing, { direction: 'directed' })),
          conversion: conversion(3, [4], [], [], [2]),
        }),
      ),
    ).toBe(message);
  });

  it('refuses an amendment whose new stroke the conversion does not list', () => {
    const { document, before } = linked('undirected');
    const command = amending(before, withHead(before, { direction: 'directed' }));
    expect(
      errorOf(applyCommand(document, { ...command, conversion: conversion(3, [5], [], [], [1]) })),
    ).toBe('conversion c3 lists stroke s5, which belongs to none of its elements');
  });

  it('reverts to the connection as it was and holds the added strokes', () => {
    const { document, before } = linked('undirected', 'yes');
    const command = amending(
      before,
      withHead(before, { direction: 'directed', from: 'n2', to: 'n1', path: reversedPath }),
    );
    const applied = unwrap(applyCommand(document, command));
    const reverted = unwrap(revertCommand(applied, command));
    expect(reverted).toEqual({
      ...document,
      strokes: document.strokes.map((s) => (s.id === 's4' ? { ...s, held: true } : s)),
    });
    expect(reverted.connections[0]).toEqual(before);
  });

  it('applies again after a revert to exactly the amended document, releasing the held stroke', () => {
    const { document, before } = linked('directed');
    const command = amending(before, withHead(before, { direction: 'bidirectional' }));
    const applied = unwrap(applyCommand(document, command));
    const reverted = unwrap(revertCommand(applied, command));
    expect(reverted.strokes.find((s) => s.id === 's4')!.held).toBe(true);
    expect(unwrap(applyCommand(reverted, command))).toEqual(applied);
  });

  it('refuses to revert when the amended connection is no longer as the conversion left it', () => {
    const { document, before } = linked('undirected');
    const command = amending(before, withHead(before, { direction: 'directed' }));
    const applied = unwrap(applyCommand(document, command));
    const relabelled = unwrap(
      applyCommand(applied, { kind: 'setLabel', elementId: 'e1', before: null, after: 'x' }),
    );
    expect(errorOf(revertCommand(relabelled, command))).toBe(
      'a connection that conversion c3 amended has changed',
    );
  });

  it('creates elements and amends a connection in one conversion', () => {
    const { document, before } = linked('undirected');
    const after = withHead(before, { direction: 'directed' });
    const command: ConvertCommand = {
      kind: 'convert',
      conversion: conversion(3, [4, 5], [3], [2], [1]),
      nodes: [node(3, 'circle', box(300, 0, 50, 50), [5])],
      connections: [],
      amendments: [{ before, after }],
    };
    // The conversion lists a connection it does not carry.
    expect(errorOf(applyCommand(document, command))).toBe(
      'conversion c3 does not list its elements',
    );
    const valid = { ...command, conversion: conversion(3, [4, 5], [3], [], [1]) };
    const result = unwrap(applyCommand(document, valid));
    expect(result.nodes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3']);
    expect(result.connections).toEqual([after]);
    const reverted = unwrap(revertCommand(result, valid));
    expect(reverted.nodes).toEqual(document.nodes);
    expect(reverted.connections).toEqual([before]);
    expect(reverted.strokes.filter((s) => s.held).map((s) => s.id)).toEqual(['s4', 's5']);
  });
});
