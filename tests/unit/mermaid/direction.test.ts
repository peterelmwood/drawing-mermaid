import { describe, expect, it } from 'vitest';
import { flowDirection } from '../../../src/core/mermaid';
import { box, connection, node } from '../../support/builders';

// Node centers: n1 (50, 50), n2 (350, 50), n3 (50, 250), n4 (150, 150).
const nodes = [
  node(1, 'rectangle', box(0, 0, 100, 100), [1]),
  node(2, 'rectangle', box(300, 0, 100, 100), [2]),
  node(3, 'rectangle', box(0, 200, 100, 100), [3]),
  node(4, 'rectangle', box(100, 100, 100, 100), [4]),
];

describe('flowDirection', () => {
  it('is top-down when there are no connections', () => {
    expect(flowDirection({ nodes, connections: [] })).toBe('TD');
    expect(flowDirection({ nodes: [], connections: [] })).toBe('TD');
  });

  it('is left-to-right when connected nodes are further apart horizontally', () => {
    expect(flowDirection({ nodes, connections: [connection(1, 1, 2, 'directed', [5])] })).toBe(
      'LR',
    );
  });

  it('is top-down when connected nodes are further apart vertically', () => {
    expect(flowDirection({ nodes, connections: [connection(1, 1, 3, 'directed', [5])] })).toBe(
      'TD',
    );
  });

  it('is top-down when the two distances are equal', () => {
    // n1 to n4 is 100 across and 100 down.
    expect(flowDirection({ nodes, connections: [connection(1, 1, 4, 'directed', [5])] })).toBe(
      'TD',
    );
  });

  it('does not depend on which way a connection points', () => {
    expect(flowDirection({ nodes, connections: [connection(1, 2, 1, 'directed', [5])] })).toBe(
      'LR',
    );
    expect(flowDirection({ nodes, connections: [connection(1, 3, 1, 'directed', [5])] })).toBe(
      'TD',
    );
  });

  it('adds the distances of all connections', () => {
    // Across: 300 (n1-n2). Down: 200 (n1-n3) + 200 (n3-n1 again) = 400.
    const connections = [
      connection(1, 1, 2, 'directed', [5]),
      connection(2, 1, 3, 'directed', [6]),
      connection(3, 3, 1, 'undirected', [7]),
    ];
    expect(flowDirection({ nodes, connections })).toBe('TD');
    // Without the last one: across 300, down 200.
    expect(flowDirection({ nodes, connections: connections.slice(0, 2) })).toBe('LR');
  });

  it('uses the centers of the nodes, not their corners', () => {
    // Corners are 0 apart across and 60 down, but centers are 100 across and 10 down.
    const wide = [
      node(1, 'rectangle', box(0, 0, 20, 100), [1]),
      node(2, 'rectangle', box(0, 60, 220, 0.0001), [2]),
    ];
    expect(
      flowDirection({ nodes: wide, connections: [connection(1, 1, 2, 'directed', [3])] }),
    ).toBe('LR');
  });

  it('ignores a connection whose node is missing', () => {
    const connections = [
      connection(1, 1, 9, 'directed', [5]),
      connection(2, 9, 2, 'directed', [6]),
    ];
    expect(flowDirection({ nodes, connections })).toBe('TD');
  });
});
