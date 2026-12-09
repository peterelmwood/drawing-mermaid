import { describe, expect, it } from 'vitest';
import { emptyState, undo, type EditState } from '../../../src/core/model';
import { serialize } from '../../../src/core/persistence';
import { savedResultSchema } from '../../../src/core/persistence/schema';
import { savedResultSchemaV1 } from '../../../src/core/persistence/schema';
import {
  performAll,
  pts,
  sampleAmendment,
  sampleState,
  stroke,
  unwrap,
} from '../../support/builders';

type Key = string | number;
type Path = readonly Key[];
type Container = Record<Key, unknown>;

/** The saved file of a state as plain data, the way it comes back from reading the file. */
function fileOf(state: EditState): unknown {
  return JSON.parse(serialize(state));
}

/** The value found by following `path` from the top of a file. */
function valueAt(file: unknown, path: Path): unknown {
  return path.reduce<unknown>((value, key) => (value as Container)[key], file);
}

/** A copy of `file` in which `change` has been made to the object or array at `path`. */
function damaged(file: unknown, path: Path, change: (target: Container) => void): unknown {
  const copy = structuredClone(file);
  change(valueAt(copy, path) as Container);
  return copy;
}

/** A copy of `file` with `value` at `path`. */
function withValue(file: unknown, path: Path, value: unknown): unknown {
  return damaged(file, path.slice(0, -1), (parent) => {
    parent[path.at(-1)!] = value;
  });
}

/** A copy of `file` without the field at `path`. */
function withoutField(file: unknown, path: Path): unknown {
  return damaged(file, path.slice(0, -1), (parent) => {
    Reflect.deleteProperty(parent, path.at(-1)!);
  });
}

/** What the schema objects to in a file, one `path: code` entry per problem; none if accepted. */
function problems(file: unknown): string[] {
  const result = savedResultSchema.safeParse(file);
  return result.success
    ? []
    : result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.code}`);
}

/** The path to every value inside a file: each field of each object, each item of each array. */
function valuePaths(value: unknown, path: Path = []): Path[] {
  if (typeof value !== 'object' || value === null) {
    return [];
  }
  const keys: Key[] = Array.isArray(value) ? value.map((_, i) => i) : Object.keys(value);
  return keys.flatMap((key) => {
    const child = [...path, key];
    return [child, ...valuePaths((value as Container)[key], child)];
  });
}

/** A value of a different JSON type from the one given. */
function ofAnotherType(value: unknown): unknown {
  if (Array.isArray(value)) {
    return {};
  }
  if (typeof value === 'object' && value !== null) {
    return [];
  }
  return typeof value === 'number' ? 'seven' : 7;
}

const line = pts([0, 0], [10, 0], [10, 10]);

/**
 * `sampleState()` after labels were set and cleared, a late arrowhead joined the connection,
 * and one stroke was drawn and undone, so that every part of the format is present: all three
 * command kinds, a conversion that amends a connection, labels that are text and labels that
 * are null, and something to redo.
 */
function fullState(): EditState {
  const amendment = sampleAmendment();
  const { before, after } = amendment.amendments[0]!;
  const edited = performAll(sampleState(), [
    { kind: 'setLabel', elementId: 'n1', before: null, after: 'Start' },
    { kind: 'setLabel', elementId: 'e1', before: null, after: 'yes' },
    { kind: 'setLabel', elementId: 'n2', before: null, after: 'Stop' },
    { kind: 'setLabel', elementId: 'n2', before: 'Stop', after: null },
    {
      ...amendment,
      amendments: [{ before: { ...before, label: 'yes' }, after: { ...after, label: 'yes' } }],
    },
    { kind: 'addStroke', stroke: stroke(6, line) },
  ]);
  return unwrap(undo(edited));
}

const full = fileOf(fullState());
const NULLABLE = ['mermaid', 'label', 'before', 'after'];

describe('savedResultSchema', () => {
  it('accepts what the app saves and hands it back unchanged', () => {
    for (const state of [emptyState(), sampleState(), fullState()]) {
      const file = fileOf(state);
      expect(problems(file)).toEqual([]);
      expect(savedResultSchema.parse(file)).toStrictEqual(file);
    }
  });

  it('yields the document and history as the model types them', () => {
    const parsed = savedResultSchema.parse(full);
    // Assigned without a cast: this line fails to compile if the schema drifts from the model.
    const state: EditState = { document: parsed.document, history: parsed.history };
    expect(state).toEqual(fullState());
  });

  it('accepts every kind of command waiting to be redone', () => {
    let state = fullState();
    while (state.history.undo.length > 0) {
      state = unwrap(undo(state));
    }
    expect(state.history.redo.map((command) => command.kind)).toEqual([
      'addStroke',
      'convert',
      'setLabel',
      'setLabel',
      'setLabel',
      'setLabel',
      'addStroke',
      'convert',
      'addStroke',
      'addStroke',
      'convert',
      'addStroke',
      'addStroke',
    ]);
    expect(problems(fileOf(state))).toEqual([]);
  });

  it.each([null, [], 'drawing-mermaid', 7, true, undefined])(
    'refuses %j in place of the whole file',
    (file) => {
      expect(problems(file)).toEqual([': invalid_type']);
    },
  );

  describe('unknown fields', () => {
    it('is tried on a file whose history holds the commands the cases below name', () => {
      expect(valueAt(full, ['history', 'undo', 0, 'kind'])).toBe('addStroke');
      expect(valueAt(full, ['history', 'undo', 2, 'kind'])).toBe('convert');
      expect(valueAt(full, ['history', 'undo', 2, 'nodes'])).toHaveLength(2);
      expect(valueAt(full, ['history', 'undo', 5, 'kind'])).toBe('convert');
      expect(valueAt(full, ['history', 'undo', 5, 'connections'])).toHaveLength(1);
      expect(valueAt(full, ['history', 'undo', 7, 'kind'])).toBe('setLabel');
      expect(valueAt(full, ['history', 'undo', 11, 'kind'])).toBe('convert');
      expect(valueAt(full, ['history', 'undo', 11, 'amendments'])).toHaveLength(1);
      expect(valueAt(full, ['document', 'conversions', 2, 'amendedConnectionIds'])).toEqual(['e1']);
      expect(valueAt(full, ['history', 'redo', 0, 'kind'])).toBe('addStroke');
    });

    it.each<[string, Path]>([
      ['the top level', []],
      ['the document', ['document']],
      ['a stroke', ['document', 'strokes', 0]],
      ['a point of a stroke', ['document', 'strokes', 0, 'points', 0]],
      ['a node', ['document', 'nodes', 0]],
      ['the bounds of a node', ['document', 'nodes', 0, 'bounds']],
      ['a connection', ['document', 'connections', 0]],
      ['a path position of a connection', ['document', 'connections', 0, 'path', 0]],
      ['a conversion', ['document', 'conversions', 0]],
      ['the counters', ['document', 'nextIds']],
      ['the history', ['history']],
      ['an addStroke command', ['history', 'undo', 0]],
      ['the stroke of an addStroke command', ['history', 'undo', 0, 'stroke']],
      ['a point in an addStroke command', ['history', 'undo', 0, 'stroke', 'points', 0]],
      ['a convert command', ['history', 'undo', 2]],
      ['the conversion of a convert command', ['history', 'undo', 2, 'conversion']],
      ['a node of a convert command', ['history', 'undo', 2, 'nodes', 0]],
      ['the bounds of a node of a convert command', ['history', 'undo', 2, 'nodes', 0, 'bounds']],
      ['a connection of a convert command', ['history', 'undo', 5, 'connections', 0]],
      ['a path position in a convert command', ['history', 'undo', 5, 'connections', 0, 'path', 0]],
      ['a setLabel command', ['history', 'undo', 7]],
      ['an amendment of a convert command', ['history', 'undo', 11, 'amendments', 0]],
      ['the connection before an amendment', ['history', 'undo', 11, 'amendments', 0, 'before']],
      ['the connection after an amendment', ['history', 'undo', 11, 'amendments', 0, 'after']],
      [
        'a path position in an amendment',
        ['history', 'undo', 11, 'amendments', 0, 'after', 'path', 0],
      ],
      ['a command waiting to be redone', ['history', 'redo', 0]],
    ])('refuses an unknown field in %s', (_name, path) => {
      const file = damaged(full, path, (target) => {
        target.extra = 1;
      });
      expect(problems(file)).toEqual([`${path.join('.')}: unrecognized_keys`]);
    });

    it('refuses a time on a path position, which is not a stroke point', () => {
      const file = withValue(full, ['document', 'connections', 0, 'path', 0, 't'], 0);
      expect(problems(file)).toEqual(['document.connections.0.path.0: unrecognized_keys']);
    });

    it('refuses a command that carries a field of another kind of command', () => {
      const file = withValue(full, ['history', 'undo', 7, 'stroke'], {
        id: 's1',
        held: false,
        points: [],
      });
      expect(problems(file)).toEqual(['history.undo.7: unrecognized_keys']);
    });
  });

  describe('every value in a file', () => {
    const paths = valuePaths(full);

    it('is reached by these tests', () => {
      const reached = paths.map((path) => path.join('.'));
      expect(reached).toEqual(
        expect.arrayContaining([
          'format',
          'version',
          'mermaid',
          'document.strokes.0.held',
          'document.strokes.0.points.1.t',
          'document.nodes.0.bounds.height',
          'document.nodes.1.label',
          'document.connections.0.path.1.y',
          'document.connections.0.strokeIds.1',
          'document.conversions.1.connectionIds.0',
          'document.conversions.1.amendedConnectionIds',
          'document.conversions.2.amendedConnectionIds.0',
          'history.undo.2.amendments',
          'history.undo.11.amendments.0.before.direction',
          'history.undo.11.amendments.0.after.strokeIds.2',
          'document.nextIds.conversion',
          'history.undo.0.stroke.points.0.x',
          'history.undo.2.nodes.1.shape',
          'history.undo.5.connections.0.direction',
          'history.undo.10.before',
          'history.redo.0.kind',
        ]),
      );
    });

    it('is refused when it has the wrong type', () => {
      const report = paths.map((path) => {
        const file = withValue(full, path, ofAnotherType(valueAt(full, path)));
        return [path.join('.'), problems(file).map((problem) => problem.split(': ')[0])];
      });
      // Exactly one problem each time, reported at the value that was changed.
      expect(report).toEqual(paths.map((path) => [path.join('.'), [path.join('.')]]));
    });

    it('is required: a file without any one field is refused', () => {
      const fields = paths.filter((path) => typeof path.at(-1) === 'string');
      const accepted = fields.filter((path) => problems(withoutField(full, path)).length === 0);
      expect(accepted).toEqual([]);
    });

    it('may be null only where the format says so', () => {
      const acceptsNull = paths
        .filter((path) => problems(withValue(full, path, null)).length === 0)
        .map((path) => path.at(-1));
      expect([...new Set(acceptsNull)].sort()).toEqual([...NULLABLE].sort());
    });

    it('is never null where it is a connection: the before and after of an amendment', () => {
      for (const side of ['before', 'after']) {
        const path = ['history', 'undo', 11, 'amendments', 0, side];
        expect(problems(withValue(full, path, null))).toEqual([`${path.join('.')}: invalid_type`]);
      }
    });
  });

  describe('labels and Mermaid text', () => {
    // The `before` and `after` of an amendment are connections, not labels.
    const paths = valuePaths(full).filter(
      (path) => NULLABLE.includes(String(path.at(-1))) && path.at(-3) !== 'amendments',
    );

    it('are found in the document, in commands, and at the top level', () => {
      expect(paths.map((path) => path.join('.'))).toEqual(
        expect.arrayContaining([
          'mermaid',
          'document.nodes.0.label',
          'document.connections.0.label',
          'history.undo.2.nodes.0.label',
          'history.undo.5.connections.0.label',
          'history.undo.7.before',
          'history.undo.7.after',
        ]),
      );
    });

    it('may each be either text or null', () => {
      for (const path of paths) {
        expect(problems(withValue(full, path, 'text'))).toEqual([]);
        expect(problems(withValue(full, path, null))).toEqual([]);
      }
    });
  });

  describe('format and version', () => {
    it.each(['mermaid', 'Drawing-Mermaid', 'drawing-mermaid ', ''])(
      'refuses the format %j',
      (format) => {
        expect(problems(withValue(full, ['format'], format))).toEqual(['format: invalid_value']);
      },
    );

    it.each([0, 1, 3, 1.5, -1])('refuses the version %j', (version) => {
      expect(problems(withValue(full, ['version'], version))).toEqual(['version: invalid_value']);
    });
  });

  describe('shapes, directions and command kinds', () => {
    const nodeShape = ['document', 'nodes', 0, 'shape'];
    const commandShape = ['history', 'undo', 2, 'nodes', 0, 'shape'];
    const linkDirection = ['document', 'connections', 0, 'direction'];
    const commandDirection = ['history', 'undo', 5, 'connections', 0, 'direction'];

    it.each(['rectangle', 'rounded', 'diamond', 'circle', 'hexagon'])(
      'accepts the shape %s',
      (shape) => {
        expect(problems(withValue(full, nodeShape, shape))).toEqual([]);
        expect(problems(withValue(full, commandShape, shape))).toEqual([]);
      },
    );

    it.each(['star', 'Hexagon', 'Rectangle', 'rectangle ', ''])('refuses the shape %j', (shape) => {
      expect(problems(withValue(full, nodeShape, shape))).toEqual([
        'document.nodes.0.shape: invalid_value',
      ]);
      expect(problems(withValue(full, commandShape, shape))).toEqual([
        'history.undo.2.nodes.0.shape: invalid_value',
      ]);
    });

    it.each(['directed', 'bidirectional', 'undirected'])('accepts the direction %s', (way) => {
      expect(problems(withValue(full, linkDirection, way))).toEqual([]);
      expect(problems(withValue(full, commandDirection, way))).toEqual([]);
    });

    it.each(['both', 'Directed', 'none', ''])('refuses the direction %j', (way) => {
      expect(problems(withValue(full, linkDirection, way))).toEqual([
        'document.connections.0.direction: invalid_value',
      ]);
      expect(problems(withValue(full, commandDirection, way))).toEqual([
        'history.undo.5.connections.0.direction: invalid_value',
      ]);
    });

    it.each(['removeStroke', 'AddStroke', 'addstroke', ''])(
      'refuses the command kind %j',
      (kind) => {
        expect(problems(withValue(full, ['history', 'undo', 0, 'kind'], kind))).toEqual([
          'history.undo.0.kind: invalid_union',
        ]);
        expect(problems(withValue(full, ['history', 'redo', 0, 'kind'], kind))).toEqual([
          'history.redo.0.kind: invalid_union',
        ]);
      },
    );

    it('reads a command by its kind: one kind with the fields of another is refused', () => {
      const file = withValue(full, ['history', 'undo', 0, 'kind'], 'setLabel');
      expect(problems(file)).toEqual([
        'history.undo.0.elementId: invalid_type',
        'history.undo.0.before: invalid_type',
        'history.undo.0.after: invalid_type',
        'history.undo.0: unrecognized_keys',
      ]);
    });
  });

  describe('numbers', () => {
    const numbers: Path[] = [
      ['document', 'strokes', 0, 'points', 0, 'x'],
      ['document', 'strokes', 0, 'points', 0, 'y'],
      ['document', 'strokes', 0, 'points', 0, 't'],
      ['document', 'nodes', 0, 'bounds', 'x'],
      ['document', 'nodes', 0, 'bounds', 'y'],
      ['document', 'nodes', 0, 'bounds', 'width'],
      ['document', 'nodes', 0, 'bounds', 'height'],
      ['document', 'connections', 0, 'path', 0, 'x'],
      ['document', 'connections', 0, 'path', 0, 'y'],
    ];
    const counters: Path[] = ['stroke', 'node', 'connection', 'conversion'].map((kind) => [
      'document',
      'nextIds',
      kind,
    ]);

    it('may be fractional or negative', () => {
      for (const path of numbers) {
        expect(problems(withValue(full, path, -3.25))).toEqual([]);
      }
    });

    it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
      'must be finite: %s is refused',
      (value) => {
        for (const path of [...numbers, ...counters]) {
          expect(problems(withValue(full, path, value))).toEqual([
            `${path.join('.')}: invalid_type`,
          ]);
        }
      },
    );

    it('must be whole for the counters', () => {
      for (const path of counters) {
        expect(problems(withValue(full, path, 6.5))).toEqual([`${path.join('.')}: invalid_type`]);
      }
    });

    it('must be exactly representable for the counters', () => {
      for (const path of counters) {
        expect(problems(withValue(full, path, Number.MAX_SAFE_INTEGER))).toEqual([]);
        expect(problems(withValue(full, path, Number.MAX_SAFE_INTEGER + 1))).toEqual([
          `${path.join('.')}: too_big`,
        ]);
      }
    });
  });

  describe('version 1', () => {
    /** A file as the first version of the app wrote it: the sample drawing without the 002 fields. */
    function version1(): unknown {
      const strip = (value: unknown): unknown => {
        if (Array.isArray(value)) {
          return value.map(strip);
        }
        if (typeof value !== 'object' || value === null) {
          return value;
        }
        const entries = Object.entries(value).filter(
          ([key]) => key !== 'amendedConnectionIds' && key !== 'amendments',
        );
        return Object.fromEntries(entries.map(([key, child]) => [key, strip(child)]));
      };
      return { ...(strip(fileOf(sampleState())) as Container), version: 1 };
    }

    const issues = (file: unknown): string[] => {
      const result = savedResultSchemaV1.safeParse(file);
      return result.success
        ? []
        : result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.code}`);
    };

    it('has its own schema, which accepts what version 1 wrote', () => {
      expect(issues(version1())).toEqual([]);
      expect(savedResultSchemaV1.parse(version1())).toStrictEqual(version1());
    });

    it('is not accepted by the schema of version 2, nor version 2 by it', () => {
      expect(problems(version1())).toContain('version: invalid_value');
      expect(issues(fileOf(sampleState()))).toContain('version: invalid_value');
    });

    it('never had a hexagon', () => {
      const path = ['document', 'nodes', 0, 'shape'];
      expect(issues(withValue(version1(), path, 'hexagon'))).toEqual([
        'document.nodes.0.shape: invalid_value',
      ]);
      expect(
        issues(withValue(version1(), ['history', 'undo', 2, 'nodes', 0, 'shape'], 'hexagon')),
      ).toEqual(['history.undo.2.nodes.0.shape: invalid_value']);
      for (const shape of ['rectangle', 'rounded', 'diamond', 'circle']) {
        expect(issues(withValue(version1(), path, shape))).toEqual([]);
      }
    });

    it('never had amended connections or amendments', () => {
      expect(
        issues(withValue(version1(), ['document', 'conversions', 0, 'amendedConnectionIds'], [])),
      ).toEqual(['document.conversions.0: unrecognized_keys']);
      expect(
        issues(
          withValue(version1(), ['history', 'undo', 2, 'conversion', 'amendedConnectionIds'], []),
        ),
      ).toEqual(['history.undo.2.conversion: unrecognized_keys']);
      expect(issues(withValue(version1(), ['history', 'undo', 2, 'amendments'], []))).toEqual([
        'history.undo.2: unrecognized_keys',
      ]);
    });

    it('still requires every field version 1 had', () => {
      for (const path of valuePaths(version1())) {
        expect(issues(withoutField(version1(), path)), path.join('.')).not.toEqual([]);
      }
    });
  });

  it('checks structure only: rules that relate parts of a file are left to the model', () => {
    let file = withValue(full, ['document', 'strokes', 0, 'id'], 'not an id');
    file = withValue(file, ['document', 'strokes', 1, 'points'], []);
    file = withValue(file, ['document', 'nodes', 0, 'bounds', 'width'], 0);
    file = withValue(file, ['document', 'nodes', 0, 'label'], '');
    file = withValue(file, ['document', 'connections', 0, 'to'], 'n1');
    file = withValue(file, ['document', 'nextIds'], {
      stroke: 0,
      node: -1,
      connection: 1,
      conversion: 1,
    });
    file = withValue(file, ['history'], { undo: [], redo: [] });
    expect(problems(file)).toEqual([]);
  });
});
