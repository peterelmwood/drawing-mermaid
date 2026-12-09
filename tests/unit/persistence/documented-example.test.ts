import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { generateMermaid } from '../../../src/core/mermaid';
import { redo, undo } from '../../../src/core/model';
import { FORMAT_VERSION, parseSavedResult, serialize } from '../../../src/core/persistence';
import { unwrap } from '../../support/builders';

// docs/file-format.md is what authors of other tools read. Its complete example must be a
// file that this app opens, or the document describes a format that does not exist.
const here = dirname(fileURLToPath(import.meta.url));
const text = readFileSync(join(here, '..', '..', '..', 'docs', 'file-format.md'), 'utf8');
const blocks = [...text.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)].map((match) => match[1]!);
const example = blocks.at(-1)!;

describe('the complete example in docs/file-format.md', () => {
  it('is the last JSON block of the document, under its own heading', () => {
    expect(text.indexOf('## A complete example')).toBeGreaterThan(0);
    expect(text.indexOf(example)).toBeGreaterThan(text.indexOf('## A complete example'));
  });

  it('is of the version the app writes', () => {
    expect((JSON.parse(example) as { version: number }).version).toBe(FORMAT_VERSION);
    expect(text).toContain(`# Saved-result file format, version ${FORMAT_VERSION}`);
  });

  it('opens', () => {
    const result = parseSavedResult(example);
    expect(result).toMatchObject({ ok: true });
  });

  it('carries the Mermaid text the app generates for it', () => {
    const state = unwrap(parseSavedResult(example));
    const { mermaid } = JSON.parse(example) as { mermaid: string };
    expect(generateMermaid(state.document)).toBe(mermaid);
    expect(mermaid).toContain('n3{{"Node 3"}}');
    expect(mermaid).toContain('n1 -->|"yes"| n2');
  });

  it('is what the app would save for that drawing', () => {
    const state = unwrap(parseSavedResult(example));
    expect(JSON.parse(serialize(state))).toEqual(JSON.parse(example));
  });

  it('shows a late arrowhead: one undo of that step gives the line back, with its label', () => {
    let state = unwrap(parseSavedResult(example));
    expect(state.document.connections[0]).toMatchObject({
      direction: 'directed',
      label: 'yes',
      strokeIds: ['s3', 's4'],
    });
    // The hexagon, its stroke, then the conversion that amended the connection.
    state = unwrap(undo(unwrap(undo(unwrap(undo(state))))));
    expect(state.document.connections[0]).toMatchObject({
      id: 'e1',
      direction: 'undirected',
      label: 'yes',
      strokeIds: ['s3'],
    });
    expect(state.document.strokes.find((stroke) => stroke.id === 's4')!.held).toBe(true);
    state = unwrap(redo(state));
    expect(state.document.connections[0]!.direction).toBe('directed');
  });
});

describe('the other JSON examples in docs/file-format.md', () => {
  it('say version 2 and list what version 2 added', () => {
    expect(blocks[0]).toContain('"version": 2');
    expect(blocks.some((block) => block.includes('"amendedConnectionIds": []'))).toBe(true);
    expect(blocks.some((block) => block.includes('"amendments": []'))).toBe(true);
  });
});
