import { describe, expect, it } from 'vitest';
import { generateMermaid } from '../../../src/core/mermaid';
import { emptyState, undo, type EditState } from '../../../src/core/model';
import { FORMAT_TAG, FORMAT_VERSION, serialize } from '../../../src/core/persistence';
import {
  box,
  conversion,
  node,
  performAll,
  pts,
  sampleState,
  stroke,
  unwrap,
} from '../../support/builders';

/** The top level of a saved file, read back as plain data. */
function topLevel(state: EditState): Record<string, unknown> {
  return JSON.parse(serialize(state)) as Record<string, unknown>;
}

/** One stroke that became one rectangle: the smallest drawing that has Mermaid text. */
function oneNodeState(): EditState {
  return performAll(emptyState(), [
    { kind: 'addStroke', stroke: stroke(1, pts([0, 0], [10, 0])) },
    {
      kind: 'convert',
      conversion: conversion(1, [1], [1]),
      nodes: [node(1, 'rectangle', box(0, 0, 10, 5), [1])],
      connections: [],
      amendments: [],
    },
  ]);
}

describe('format constants', () => {
  it('names the format and its version', () => {
    expect(FORMAT_TAG).toBe('drawing-mermaid');
    expect(FORMAT_VERSION).toBe(2);
  });
});

describe('serialize', () => {
  it('writes an empty drawing as compact JSON with the fields in the published order', () => {
    expect(serialize(emptyState())).toBe(
      '{"format":"drawing-mermaid","version":2,"mermaid":null,' +
        '"document":{"strokes":[],"nodes":[],"connections":[],"conversions":[],' +
        '"nextIds":{"stroke":1,"node":1,"connection":1,"conversion":1}},' +
        '"history":{"undo":[],"redo":[]}}',
    );
  });

  it('writes a drawing with a node, its Mermaid text, and the steps that made it', () => {
    const s1 = '{"id":"s1","points":[{"x":0,"y":0,"t":0},{"x":10,"y":0,"t":10}],"held":false}';
    const n1 =
      '{"id":"n1","shape":"rectangle","bounds":{"x":0,"y":0,"width":10,"height":5},' +
      '"label":null,"strokeIds":["s1"]}';
    const c1 =
      '{"id":"c1","strokeIds":["s1"],"nodeIds":["n1"],"connectionIds":[],' +
      '"amendedConnectionIds":[]}';
    expect(serialize(oneNodeState())).toBe(
      '{"format":"drawing-mermaid","version":2,' +
        '"mermaid":"flowchart TD\\n    n1[\\"Node 1\\"]",' +
        `"document":{"strokes":[${s1}],"nodes":[${n1}],"connections":[],"conversions":[${c1}],` +
        '"nextIds":{"stroke":2,"node":2,"connection":1,"conversion":2}},' +
        `"history":{"undo":[{"kind":"addStroke","stroke":${s1}},` +
        `{"kind":"convert","conversion":${c1},"nodes":[${n1}],"connections":[],` +
        '"amendments":[]}],"redo":[]}}',
    );
  });

  it('puts the top-level fields in the order format, version, mermaid, document, history', () => {
    expect(Object.keys(topLevel(sampleState()))).toEqual([
      'format',
      'version',
      'mermaid',
      'document',
      'history',
    ]);
  });

  it('tags the file with the format name and version', () => {
    const file = topLevel(sampleState());
    expect(file.format).toBe(FORMAT_TAG);
    expect(file.version).toBe(FORMAT_VERSION);
  });

  it('includes the Mermaid text of the document', () => {
    const state = sampleState();
    const { mermaid } = topLevel(state);
    expect(mermaid).toBe('flowchart TD\n    n1["Node 1"]\n    n2{"Node 2"}\n    n1 --> n2');
    expect(mermaid).toBe(generateMermaid(state.document));
  });

  it('stores null for the Mermaid text when nothing has been converted', () => {
    const sketch = performAll(emptyState(), [
      { kind: 'addStroke', stroke: stroke(1, pts([0, 0], [10, 0])) },
    ]);
    expect(topLevel(sketch).mermaid).toBeNull();
  });

  it('stores the document and both history stacks unchanged', () => {
    const state = unwrap(undo(unwrap(undo(sampleState()))));
    expect(state.history.redo).toHaveLength(2);
    const file = topLevel(state);
    expect(file.document).toEqual(state.document);
    expect(file.history).toEqual(state.history);
  });

  it('uses no indentation or line breaks', () => {
    const text = serialize(sampleState());
    expect(text).toBe(JSON.stringify(JSON.parse(text)));
  });

  it('leaves out anything the caller keeps beside the document and history', () => {
    const session = { ...sampleState(), dirty: true };
    expect(serialize(session)).toBe(serialize(sampleState()));
    expect(serialize(session)).not.toContain('dirty');
  });
});
