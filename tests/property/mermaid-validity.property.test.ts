// @vitest-environment jsdom
//
// Whatever is drawn, converted and typed, the generated text is a valid Mermaid flowchart
// (FR-020), and no label can break it (FR-027). Mermaid's own parser is the judge.

import * as fc from 'fast-check';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import { generateMermaid } from '../../src/core/mermaid';
import { validateDocument } from '../../src/core/model';
import { label, session } from '../support/arbitraries';
import { box, conversion, node, pts, stroke } from '../support/builders';

mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });

async function accepted(text: string): Promise<boolean> {
  return (await mermaid.parse(text, { suppressErrors: true })) !== false;
}

describe('generated Mermaid text', () => {
  it('is accepted by Mermaid for every generated session', async () => {
    await fc.assert(
      fc.property(session(), async (state) => {
        const text = generateMermaid(state.document);
        if (state.document.nodes.length === 0) {
          expect(text).toBeNull();
          return;
        }
        expect(text).not.toBeNull();
        expect(await accepted(text!), text!).toBe(true);
      }),
      { numRuns: 150 },
    );
  });

  it('is accepted by Mermaid whatever a node and a connection are labelled', async () => {
    await fc.assert(
      fc.property(label, label, label, async (first, second, between) => {
        const line = pts([0, 0], [10, 10]);
        const document = {
          strokes: [1, 2, 3, 4, 5].map((n) => stroke(n, line)),
          nodes: [
            node(1, 'rounded', box(0, 0, 100, 50), [1], first),
            node(2, 'diamond', box(0, 200, 100, 50), [2], second),
            node(3, 'hexagon', box(200, 0, 100, 50), [4], first),
            node(4, 'hexagon', box(200, 200, 100, 50), [5], null),
          ],
          connections: [
            {
              id: 'e1',
              from: 'n1',
              to: 'n2',
              direction: 'directed' as const,
              label: between,
              path: [
                { x: 50, y: 50 },
                { x: 50, y: 200 },
              ],
              strokeIds: ['s3'],
            },
          ],
          conversions: [conversion(1, [1, 2, 3, 4, 5], [1, 2, 3, 4], [1])],
          nextIds: { stroke: 6, node: 5, connection: 2, conversion: 2 },
        };
        expect(validateDocument(document).ok).toBe(true);
        const text = generateMermaid(document)!;
        expect(await accepted(text), text).toBe(true);
      }),
      { numRuns: 300 },
    );
  });

  it('has one line for the header, one for each node and one for each connection', async () => {
    await fc.assert(
      fc.property(session(), (state) => {
        const { nodes, connections } = state.document;
        const text = generateMermaid(state.document);
        if (text === null) {
          expect(nodes).toHaveLength(0);
          return;
        }
        expect(text.split('\n')).toHaveLength(1 + nodes.length + connections.length);
      }),
    );
  });
});
