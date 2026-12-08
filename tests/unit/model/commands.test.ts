import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  emptyDocument,
  revertCommand,
  validateDocument,
  type Command,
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
    };
    expect(errorOf(applyCommand(afterFirst, reusesStroke))).toBe(
      'stroke s1 belongs to more than one element',
    );

    const nothing: ConvertCommand = {
      kind: 'convert',
      conversion: conversion(1, [], []),
      nodes: [],
      connections: [],
    };
    expect(errorOf(applyCommand(twoStrokes(), nothing))).toBe('conversion c1 created no elements');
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
