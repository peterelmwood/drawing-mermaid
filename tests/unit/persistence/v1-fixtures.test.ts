import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { generateMermaid } from '../../../src/core/mermaid';
import { historyProblem, redo, undo, validateDocument } from '../../../src/core/model';
import { parseSavedResult, serialize } from '../../../src/core/persistence';
import { savedResultSchema, savedResultSchemaV1 } from '../../../src/core/persistence/schema';
import { unwrap } from '../../support/builders';

// Files written by the first version of the app (commit 6e7f9b4), kept byte for byte.
// docs/file-format.md promises that they open in every later version (002 FR-072).
const directory = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'v1');
const names = readdirSync(directory)
  .filter((file) => file.endsWith('.dmd.json'))
  .sort();

type Json = Record<string, unknown>;
interface V1File {
  format: string;
  version: number;
  mermaid: string | null;
  document: Json & { conversions: Json[]; nodes: Json[]; connections: Json[] };
  history: { undo: Json[]; redo: Json[] };
}

function textOf(name: string): string {
  return readFileSync(join(directory, name), 'utf8');
}

function fileOf(name: string): V1File {
  return JSON.parse(textOf(name)) as V1File;
}

/** What a version 1 file holds once it is open: nothing amended, anywhere. */
function upgraded(file: V1File): unknown {
  const commands = (list: Json[]): Json[] =>
    list.map((command) =>
      command.kind === 'convert'
        ? {
            ...command,
            conversion: { ...(command.conversion as Json), amendedConnectionIds: [] },
            amendments: [],
          }
        : command,
    );
  return {
    document: {
      ...file.document,
      conversions: file.document.conversions.map((conversion) => ({
        ...conversion,
        amendedConnectionIds: [],
      })),
    },
    history: { undo: commands(file.history.undo), redo: commands(file.history.redo) },
  };
}

describe('the files of version 1', () => {
  it('are all here', () => {
    expect(names.length).toBeGreaterThanOrEqual(28);
    expect(names).toContain('documented-example.dmd.json');
    expect(names).toContain('late-arrowhead-1.dmd.json');
  });

  it('cover conversions, labels, held strokes and steps waiting to be redone', () => {
    const files = names.map(fileOf);
    const commands = files.flatMap((file) => [...file.history.undo, ...file.history.redo]);
    expect(files.every((file) => file.version === 1)).toBe(true);
    expect(commands.some((command) => command.kind === 'convert')).toBe(true);
    expect(commands.some((command) => command.kind === 'setLabel')).toBe(true);
    expect(files.some((file) => file.history.redo.length > 0)).toBe(true);
    expect(files.some((file) => file.history.redo.some((c) => c.kind === 'convert'))).toBe(true);
    expect(files.some((file) => JSON.stringify(file.document).includes('"held":true'))).toBe(true);
    expect(files.some((file) => file.document.connections.length > 0)).toBe(true);
    for (const shape of ['rectangle', 'rounded', 'diamond', 'circle']) {
      expect(files.some((file) => file.document.nodes.some((node) => node.shape === shape))).toBe(
        true,
      );
    }
  });

  describe.each(names)('%s', (name) => {
    const file = fileOf(name);

    it('has the structure of version 1, and not that of version 2', () => {
      expect(savedResultSchemaV1.safeParse(file).success).toBe(true);
      expect(savedResultSchema.safeParse(file).success).toBe(false);
    });

    it('opens as the drawing and history that were saved, with nothing amended', () => {
      expect(parseSavedResult(textOf(name))).toStrictEqual({ ok: true, value: upgraded(file) });
    });

    it('opens as a valid drawing whose history produces it', () => {
      const state = unwrap(parseSavedResult(textOf(name)));
      expect(validateDocument(state.document).ok).toBe(true);
      expect(historyProblem(state)).toBeNull();
    });

    it('gives the Mermaid text that was saved with it', () => {
      const state = unwrap(parseSavedResult(textOf(name)));
      expect(generateMermaid(state.document)).toBe(file.mermaid);
    });

    it('is saved again as version 2 and reopens as the same drawing', () => {
      const state = unwrap(parseSavedResult(textOf(name)));
      const saved = serialize(state);
      expect((JSON.parse(saved) as V1File).version).toBe(2);
      expect(savedResultSchema.safeParse(JSON.parse(saved)).success).toBe(true);
      expect(parseSavedResult(saved)).toStrictEqual({ ok: true, value: state });
    });

    it('can be undone to an empty drawing and redone to the end', () => {
      let state = unwrap(parseSavedResult(textOf(name)));
      while (state.history.redo.length > 0) {
        state = unwrap(redo(state));
      }
      const end = state.document;
      while (state.history.undo.length > 0) {
        state = unwrap(undo(state));
      }
      expect(state.document.nodes).toEqual([]);
      expect(state.document.connections).toEqual([]);
      expect(state.document.strokes).toEqual([]);
      while (state.history.redo.length > 0) {
        state = unwrap(redo(state));
      }
      expect(state.document.nodes).toEqual(end.nodes);
      expect(state.document.connections).toEqual(end.connections);
      expect(state.document.conversions).toEqual(end.conversions);
    });
  });
});

describe('a file that says version 1', () => {
  const name = 'flowchart-1.dmd.json';

  function refusalAfter(change: (file: V1File) => void): unknown {
    const file = fileOf(name);
    change(file);
    return parseSavedResult(JSON.stringify(file));
  }

  it('is refused when it holds a hexagon, which version 1 did not have', () => {
    expect(refusalAfter((file) => (file.document.nodes[0]!.shape = 'hexagon'))).toMatchObject({
      ok: false,
      check: 4,
      detail: expect.stringMatching(/^document\.nodes\.0\.shape: /) as unknown,
    });
  });

  it('is refused when a conversion lists amended connections', () => {
    expect(
      refusalAfter((file) => (file.document.conversions[0]!.amendedConnectionIds = [])),
    ).toMatchObject({ ok: false, check: 4 });
  });

  it('is refused when a convert command carries amendments', () => {
    expect(
      refusalAfter((file) => {
        const command = file.history.undo.find((c) => c.kind === 'convert')!;
        command.amendments = [];
      }),
    ).toMatchObject({ ok: false, check: 4 });
  });

  it('is refused as version 2 until it has the fields version 2 added', () => {
    expect(refusalAfter((file) => (file.version = 2))).toMatchObject({
      ok: false,
      check: 4,
      detail: expect.stringMatching(/amendedConnectionIds|amendments/) as unknown,
    });
  });
});
