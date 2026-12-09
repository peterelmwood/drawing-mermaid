import { describe, expect, it } from 'vitest';
import { generateMermaid } from '../../../src/core/mermaid';
import { box, connection, node, sampleDocument } from '../../support/builders';

const path = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
];

describe('generateMermaid', () => {
  it('reproduces the example in the contract exactly', () => {
    const nodes = [
      node(1, 'rectangle', box(0, 0, 100, 50), [1], 'Start'),
      node(2, 'diamond', box(0, 150, 100, 80), [2], 'Valid?'),
      node(3, 'circle', box(0, 350, 80, 80), [3]),
    ];
    const connections = [
      connection(1, 1, 2, 'directed', [4]),
      connection(2, 2, 1, 'directed', [5], path, 'no'),
      connection(3, 2, 3, 'undirected', [6]),
    ];
    expect(generateMermaid({ nodes, connections })).toBe(
      [
        'flowchart TD',
        '    n1["Start"]',
        '    n2{"Valid?"}',
        '    n3(("Node 3"))',
        '    n1 --> n2',
        '    n2 -->|"no"| n1',
        '    n2 --- n3',
      ].join('\n'),
    );
  });

  it('gives nothing at all when there are no nodes', () => {
    expect(generateMermaid({ nodes: [], connections: [] })).toBeNull();
  });

  it('writes one line per shape with its own brackets', () => {
    const nodes = [
      node(1, 'rectangle', box(0, 0, 10, 10), [1]),
      node(2, 'rounded', box(0, 0, 10, 10), [2]),
      node(3, 'diamond', box(0, 0, 10, 10), [3]),
      node(4, 'circle', box(0, 0, 10, 10), [4]),
      node(5, 'hexagon', box(0, 0, 10, 10), [5]),
    ];
    expect(generateMermaid({ nodes, connections: [] })).toBe(
      'flowchart TD\n    n1["Node 1"]\n    n2("Node 2")\n    n3{"Node 3"}\n    n4(("Node 4"))' +
        '\n    n5{{"Node 5"}}',
    );
  });

  it('writes a hexagon in double braces, with its label escaped like any other', () => {
    const nodes = [
      node(1, 'hexagon', box(0, 0, 10, 10), [1], 'Prepare "x"'),
      node(2, 'hexagon', box(0, 100, 10, 10), [2]),
    ];
    const connections = [connection(1, 1, 2, 'directed', [3], path, 'then')];
    expect(generateMermaid({ nodes, connections })).toBe(
      [
        'flowchart TD',
        '    n1{{"Prepare #34;x#34;"}}',
        '    n2{{"Node 2"}}',
        '    n1 -->|"then"| n2',
      ].join('\n'),
    );
  });

  it('writes each connection direction with and without a label', () => {
    const nodes = [
      node(1, 'rectangle', box(0, 0, 10, 10), [1]),
      node(2, 'rectangle', box(0, 100, 10, 10), [2]),
    ];
    const connections = [
      connection(1, 1, 2, 'directed', [3]),
      connection(2, 1, 2, 'bidirectional', [4]),
      connection(3, 1, 2, 'undirected', [5]),
      connection(4, 2, 1, 'directed', [6], path, 'a'),
      connection(5, 2, 1, 'bidirectional', [7], path, 'b'),
      connection(6, 2, 1, 'undirected', [8], path, 'c'),
    ];
    expect(generateMermaid({ nodes, connections })?.split('\n').slice(3)).toEqual([
      '    n1 --> n2',
      '    n1 <--> n2',
      '    n1 --- n2',
      '    n2 -->|"a"| n1',
      '    n2 <-->|"b"| n1',
      '    n2 ---|"c"| n1',
    ]);
  });

  it('escapes node and connection labels', () => {
    const nodes = [
      node(1, 'rectangle', box(0, 0, 10, 10), [1], 'Say "hi"'),
      node(2, 'rectangle', box(0, 100, 10, 10), [2]),
    ];
    const connections = [connection(1, 1, 2, 'directed', [3], path, 'a|b')];
    expect(generateMermaid({ nodes, connections })).toBe(
      'flowchart TD\n    n1["Say #34;hi#34;"]\n    n2["Node 2"]\n    n1 -->|"a#124;b"| n2',
    );
  });

  it('uses the flow direction of the drawing', () => {
    const nodes = [
      node(1, 'rectangle', box(0, 0, 10, 10), [1]),
      node(2, 'rectangle', box(300, 0, 10, 10), [2]),
    ];
    const text = generateMermaid({ nodes, connections: [connection(1, 1, 2, 'directed', [3])] });
    expect(text?.split('\n')[0]).toBe('flowchart LR');
  });

  it('has no trailing line feed and indents every line after the first by four spaces', () => {
    const text = generateMermaid(sampleDocument()) ?? '';
    expect(text.endsWith('\n')).toBe(false);
    const [first, ...rest] = text.split('\n');
    expect(first).toBe('flowchart TD');
    expect(rest).toHaveLength(3);
    for (const line of rest) {
      expect(line).toMatch(/^ {4}\S/);
    }
  });

  it('writes nodes and connections in the order they are stored', () => {
    expect(generateMermaid(sampleDocument())).toBe(
      'flowchart TD\n    n1["Node 1"]\n    n2{"Node 2"}\n    n1 --> n2',
    );
  });

  it('gives the same text for equal documents', () => {
    expect(generateMermaid(sampleDocument())).toBe(generateMermaid(sampleDocument()));
  });
});
