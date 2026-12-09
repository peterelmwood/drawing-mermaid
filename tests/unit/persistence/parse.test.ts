import { describe, expect, it } from 'vitest';
import {
  emptyState,
  historyProblem,
  undo,
  validateDocument,
  type EditState,
} from '../../../src/core/model';
import {
  FORMAT_TAG,
  FORMAT_VERSION,
  MAX_FILE_BYTES,
  MESSAGE_DAMAGED,
  MESSAGE_NEWER_VERSION,
  MESSAGE_NOT_A_RESULT,
  MESSAGE_NOT_JSON,
  MESSAGE_TOO_LARGE,
  parseSavedResult,
  serialize,
  type ParseResult,
} from '../../../src/core/persistence';
import { errorOf, performAll, pts, sampleState, stroke, unwrap } from '../../support/builders';

type Key = string | number;
type Container = Record<Key, unknown>;
type Refusal = Extract<ParseResult, { ok: false }>;

/** The saved file of a state as plain data that a test may damage before writing it out again. */
function fileOf(state: EditState): Container {
  return JSON.parse(serialize(state)) as Container;
}

/** The object or array found by following `path` from the top of a file. */
function at(file: Container, ...path: Key[]): Container {
  return path.reduce((value, key) => value[key] as Container, file);
}

/** The refusal of a file given as text; throws if the file was opened. */
function refusal(text: string): Refusal {
  const result = parseSavedResult(text);
  if (result.ok) {
    throw new Error('expected the file to be refused, but it was opened');
  }
  return result;
}

/** The refusal of a file given as data. */
function refusalOf(file: unknown): Refusal {
  return refusal(JSON.stringify(file));
}

/** The document and history a damaged file claims to hold, for checking a test's premises. */
function claimed(file: Container): EditState {
  return { document: file.document, history: file.history } as EditState;
}

const line = pts([0, 0], [10, 0], [10, 10]);

/** `sampleState()` with labels on a node and on the connection, and one more stroke. */
function labelledState(): EditState {
  return performAll(sampleState(), [
    { kind: 'setLabel', elementId: 'n1', before: null, after: 'Größe "A" \\ ok?' },
    { kind: 'setLabel', elementId: 'e1', before: null, after: 'yes' },
    { kind: 'addStroke', stroke: stroke(6, line) },
  ]);
}

/** The state after undoing `steps` times. */
function undone(state: EditState, steps: number): EditState {
  let current = state;
  for (let i = 0; i < steps; i++) {
    current = unwrap(undo(current));
  }
  return current;
}

describe('limits and messages', () => {
  it('accepts files of up to 20 MB', () => {
    expect(MAX_FILE_BYTES).toBe(20_971_520);
  });

  it('explains each refusal in plain language', () => {
    expect(MESSAGE_TOO_LARGE).toBe(
      'This file is too large to be a drawing-mermaid result. Choose a file that was saved from this app.',
    );
    expect(MESSAGE_NOT_JSON).toBe(
      'This file is not a drawing-mermaid result, or it is damaged. Choose a file that was saved from this app.',
    );
    expect(MESSAGE_NOT_A_RESULT).toBe(
      'This file is not a drawing-mermaid result. Choose a file that was saved from this app.',
    );
    expect(MESSAGE_NEWER_VERSION).toBe(
      'This file was made by a newer version of drawing-mermaid. Update the app to open it.',
    );
    expect(MESSAGE_DAMAGED).toBe(
      'This file is damaged and cannot be opened. Your current drawing has not been changed.',
    );
  });
});

describe('parseSavedResult', () => {
  describe('round trip', () => {
    it('reopens an empty drawing', () => {
      expect(parseSavedResult(serialize(emptyState()))).toStrictEqual({
        ok: true,
        value: emptyState(),
      });
    });

    it('reopens a drawing with nodes, a connection and a sketch stroke', () => {
      expect(parseSavedResult(serialize(sampleState()))).toStrictEqual({
        ok: true,
        value: sampleState(),
      });
    });

    it('reopens a drawing with labels and undone steps, at every depth of undo', () => {
      const state = labelledState();
      const steps = state.history.undo.length;
      expect(steps).toBe(10);
      for (let depth = 0; depth <= steps; depth++) {
        const saved = undone(state, depth);
        expect(saved.history.redo).toHaveLength(depth);
        expect(parseSavedResult(serialize(saved))).toStrictEqual({ ok: true, value: saved });
      }
    });

    it('keeps the labels, the redo stack and held strokes of the saved drawing', () => {
      // Two undos take back the extra stroke and the connection's label.
      const result = parseSavedResult(serialize(undone(labelledState(), 2)));
      const opened = unwrap(result);
      expect(opened.document.nodes[0]?.label).toBe('Größe "A" \\ ok?');
      expect(opened.document.connections[0]?.label).toBeNull();
      expect(opened.history.redo.map((command) => command.kind)).toEqual(['addStroke', 'setLabel']);

      // Five undos also take back the node's label, stroke s5, and the conversion of s3 and s4.
      const sketch = unwrap(parseSavedResult(serialize(undone(labelledState(), 5))));
      expect(sketch.document.connections).toEqual([]);
      expect(sketch.document.strokes.map((s) => s.held)).toEqual([false, false, true, true]);
    });

    it('returns the document and history and nothing else', () => {
      const result = parseSavedResult(serialize(sampleState()));
      expect(Object.keys(result)).toEqual(['ok', 'value']);
      expect(Object.keys(unwrap(result))).toEqual(['document', 'history']);
    });

    it('ignores the stored Mermaid text, which the app regenerates', () => {
      const file = fileOf(sampleState());
      file.mermaid = 'flowchart LR\n    somethingElse';
      expect(parseSavedResult(JSON.stringify(file))).toStrictEqual({
        ok: true,
        value: sampleState(),
      });
      file.mermaid = null;
      expect(parseSavedResult(JSON.stringify(file))).toStrictEqual({
        ok: true,
        value: sampleState(),
      });
    });

    it('reads indented JSON and a version written as 2.0', () => {
      const pretty = JSON.stringify(fileOf(sampleState()), null, 2);
      expect(unwrap(parseSavedResult(pretty))).toEqual(sampleState());
      const text = serialize(sampleState()).replace('"version":2,', '"version":2.0,');
      expect(text).toContain('"version":2.0,');
      expect(unwrap(parseSavedResult(text))).toEqual(sampleState());
    });
  });

  describe('check 0: size', () => {
    const saved = serialize(sampleState());

    it('opens a file of exactly the largest size', () => {
      const text = saved + ' '.repeat(MAX_FILE_BYTES - saved.length);
      expect(text).toHaveLength(MAX_FILE_BYTES);
      expect(unwrap(parseSavedResult(text))).toEqual(sampleState());
    });

    it('refuses a file one character larger, even though it is otherwise sound', () => {
      const text = saved + ' '.repeat(MAX_FILE_BYTES - saved.length + 1);
      expect(text).toHaveLength(MAX_FILE_BYTES + 1);
      expect(refusal(text)).toStrictEqual({
        ok: false,
        check: 0,
        error: MESSAGE_TOO_LARGE,
        detail: 'the text has 20971521 characters; the limit is 20971520',
      });
    });

    it('looks at the size before the content', () => {
      expect(refusal('x'.repeat(MAX_FILE_BYTES + 1)).check).toBe(0);
      expect(refusal('x'.repeat(MAX_FILE_BYTES)).check).toBe(1);
    });
  });

  describe('check 1: JSON', () => {
    const saved = serialize(sampleState());

    it.each([
      ['an empty file', ''],
      ['plain text', 'flowchart TD'],
      ['a file cut short', saved.slice(0, -1)],
      ['a file cut in half', saved.slice(0, saved.length / 2)],
      ['a file with text after the end', `${saved}}`],
      ['JSON with a trailing comma', '{"format":"drawing-mermaid",}'],
      ['JSON with single quotes', "{'format':'drawing-mermaid'}"],
      ['a number JSON cannot hold', saved.replace('"version":2,', '"version":NaN,')],
    ])('refuses %s', (_name, text) => {
      let reason = '';
      try {
        JSON.parse(text);
      } catch (error) {
        reason = String(error);
      }
      expect(reason).toMatch(/^SyntaxError: ./);
      expect(refusal(text)).toStrictEqual({
        ok: false,
        check: 1,
        error: MESSAGE_NOT_JSON,
        detail: `not valid JSON: ${reason}`,
      });
    });
  });

  describe('check 2: format', () => {
    it.each(['null', '[]', '[{"format":"drawing-mermaid"}]', '7', '"drawing-mermaid"', 'true'])(
      'refuses the JSON value %s, which is not an object',
      (text) => {
        expect(refusal(text)).toStrictEqual({
          ok: false,
          check: 2,
          error: MESSAGE_NOT_A_RESULT,
          detail: 'the top level is not an object',
        });
      },
    );

    it.each([
      ['no format', {}],
      ['another format', { format: 'mermaid' }],
      ['the format in other letter case', { format: 'Drawing-Mermaid' }],
      ['the format with a space after it', { format: 'drawing-mermaid ' }],
      ['a format that is not text', { format: 1 }],
      ['a format of null', { format: null }],
      ['the format inside a list', { format: ['drawing-mermaid'] }],
      ['the format under another name', { Format: 'drawing-mermaid' }],
    ])('refuses an object with %s', (_name, header) => {
      expect(refusalOf(header)).toStrictEqual({
        ok: false,
        check: 2,
        error: MESSAGE_NOT_A_RESULT,
        detail: '"format" is not "drawing-mermaid"',
      });
    });

    it('refuses an otherwise sound file with another format', () => {
      const file = fileOf(sampleState());
      file.format = 'drawing';
      expect(refusalOf(file)).toMatchObject({ check: 2, error: MESSAGE_NOT_A_RESULT });
    });

    it('expects the tag the app writes', () => {
      expect(FORMAT_TAG).toBe('drawing-mermaid');
      expect(fileOf(sampleState()).format).toBe('drawing-mermaid');
    });
  });

  describe('check 3: version', () => {
    it('opens the version the app writes', () => {
      expect(FORMAT_VERSION).toBe(2);
      expect(fileOf(sampleState()).version).toBe(2);
    });

    it.each([3, 4, 1000, 2 ** 53, 1e21])(
      'says a file of version %s was made by a newer app',
      (version) => {
        const file = fileOf(sampleState());
        file.version = version;
        expect(refusalOf(file)).toStrictEqual({
          ok: false,
          check: 3,
          error: MESSAGE_NEWER_VERSION,
          detail: `version ${version} is newer than version 2`,
        });
      },
    );

    it.each([0, -1, -2, 1.5, 2.5, 0.5, '1', '2', true, null, [1], [2], { number: 2 }])(
      'says a file of version %j is damaged',
      (version) => {
        const file = fileOf(sampleState());
        file.version = version;
        expect(refusalOf(file)).toStrictEqual({
          ok: false,
          check: 3,
          error: MESSAGE_DAMAGED,
          detail: '"version" is not 1 or 2',
        });
      },
    );

    it('says a file without a version is damaged', () => {
      const file = fileOf(sampleState());
      Reflect.deleteProperty(file, 'version');
      expect(refusalOf(file)).toStrictEqual({
        ok: false,
        check: 3,
        error: MESSAGE_DAMAGED,
        detail: '"version" is not 1 or 2',
      });
    });

    it('says a file whose version is too large to be a number is damaged', () => {
      const text = serialize(sampleState()).replace('"version":2,', '"version":1e999,');
      expect(text).toContain('"version":1e999,');
      expect(refusal(text)).toMatchObject({ check: 3, error: MESSAGE_DAMAGED });
    });
  });

  describe('check 4: structure', () => {
    it('refuses an unknown field at the top level', () => {
      const file = fileOf(sampleState());
      file.extra = 1;
      expect(refusalOf(file)).toStrictEqual({
        ok: false,
        check: 4,
        error: MESSAGE_DAMAGED,
        detail: 'top level: Unrecognized key: "extra"',
      });
    });

    it('refuses a value of the wrong type and says where it is', () => {
      const file = fileOf(sampleState());
      at(file, 'document', 'strokes', 0, 'points', 1).x = '10';
      expect(refusalOf(file)).toStrictEqual({
        ok: false,
        check: 4,
        error: MESSAGE_DAMAGED,
        detail: 'document.strokes.0.points.1.x: Invalid input: expected number, received string',
      });
    });

    it('refuses a file with a field missing', () => {
      const file = fileOf(sampleState());
      Reflect.deleteProperty(file, 'history');
      expect(refusalOf(file)).toStrictEqual({
        ok: false,
        check: 4,
        error: MESSAGE_DAMAGED,
        detail: 'history: Invalid input: expected object, received undefined',
      });
    });

    it('reports the first problem when there are several', () => {
      const file = fileOf(sampleState());
      at(file, 'document', 'nextIds').node = 2.5;
      at(file, 'history').extra = 1;
      const result = refusalOf(file);
      expect(result.check).toBe(4);
      expect(result.detail).toMatch(/^document\.nextIds\.node: ./);
    });

    it.each<[string, (file: Container) => void]>([
      ['no Mermaid field', (file) => Reflect.deleteProperty(file, 'mermaid')],
      ['Mermaid text that is a number', (file) => (file.mermaid = 7)],
      [
        'an unknown field in a stroke',
        (file) => (at(file, 'document', 'strokes', 0).color = 'red'),
      ],
      ['an unknown field in a command', (file) => (at(file, 'history', 'undo', 0).extra = 1)],
      ['an unknown kind of command', (file) => (at(file, 'history', 'undo', 0).kind = 'erase')],
      ['an unknown shape', (file) => (at(file, 'document', 'nodes', 0).shape = 'star')],
      ['a label that is a number', (file) => (at(file, 'document', 'nodes', 0).label = 7)],
      ['a list where the document should be', (file) => (file.document = [])],
      ['null where the history should be', (file) => (file.history = null)],
    ])('refuses a file with %s', (_name, damage) => {
      const file = fileOf(sampleState());
      damage(file);
      expect(refusalOf(file)).toMatchObject({ check: 4, error: MESSAGE_DAMAGED });
    });

    it('refuses a coordinate too large to be a number', () => {
      const text = serialize(sampleState()).replace('"bounds":{"x":0,', '"bounds":{"x":1e999,');
      expect(text).toContain('"bounds":{"x":1e999,');
      expect(refusal(text)).toMatchObject({
        check: 4,
        error: MESSAGE_DAMAGED,
        detail: 'document.nodes.0.bounds.x: Invalid input: expected number, received Infinity',
      });
    });
  });

  describe('check 5: invariants of the document', () => {
    it.each<[string, (file: Container) => void, string]>([
      [
        'an id that does not match its pattern',
        (file) => (at(file, 'document', 'strokes', 0).id = 'x1'),
        '"x1" is not a stroke id',
      ],
      [
        'a counter that does not exceed the ids in use',
        (file) => (at(file, 'document', 'nextIds').stroke = 5),
        'the next stroke number is not greater than every used stroke number',
      ],
      [
        'a stroke of one point',
        (file) => (at(file, 'document', 'strokes', 4).points = [{ x: 0, y: 0, t: 0 }]),
        'stroke s5 has fewer than 2 points',
      ],
      [
        'a label of more than 100 characters',
        (file) => (at(file, 'document', 'nodes', 0).label = 'a'.repeat(101)),
        'node n1 has an invalid label',
      ],
      [
        'a connection from a node to itself',
        (file) => (at(file, 'document', 'connections', 0).to = 'n1'),
        'connection e1 joins a node to itself',
      ],
      [
        'a connection to a node that does not exist',
        (file) => (at(file, 'document', 'connections', 0).to = 'n9'),
        'connection e1 refers to a node that does not exist',
      ],
      [
        'a stroke used by two elements',
        (file) => (at(file, 'document', 'nodes', 1).strokeIds = ['s1']),
        'stroke s1 belongs to more than one element',
      ],
      [
        'an element made from a held stroke',
        (file) => (at(file, 'document', 'strokes', 0).held = true),
        'n1 uses the held stroke s1',
      ],
      [
        'an element that no conversion records',
        (file) => (at(file, 'document', 'conversions', 0).nodeIds = ['n1']),
        'conversion c1 lists stroke s2, which belongs to none of its elements',
      ],
    ])('refuses a document with %s', (_name, damage, detail) => {
      const file = fileOf(sampleState());
      damage(file);
      expect(errorOf(validateDocument(claimed(file).document))).toBe(detail);
      expect(refusalOf(file)).toStrictEqual({
        ok: false,
        check: 5,
        error: MESSAGE_DAMAGED,
        detail,
      });
    });

    it('refuses an invalid document even when its history agrees with it', () => {
      const file = fileOf(sampleState());
      // The same zero-width node in the document and in the conversion that made it.
      at(file, 'document', 'nodes', 0, 'bounds').width = 0;
      at(file, 'history', 'undo', 2, 'nodes', 0, 'bounds').width = 0;
      expect(historyProblem(claimed(file))).toBeNull();
      expect(refusalOf(file)).toStrictEqual({
        ok: false,
        check: 5,
        error: MESSAGE_DAMAGED,
        detail: 'node n1 has invalid bounds',
      });
    });
  });

  describe('check 6: history consistent with the document', () => {
    it('refuses a valid document whose history is empty', () => {
      const file = fileOf(sampleState());
      file.history = { undo: [], redo: [] };
      expect(validateDocument(claimed(file).document).ok).toBe(true);
      expect(refusalOf(file)).toStrictEqual({
        ok: false,
        check: 6,
        error: MESSAGE_DAMAGED,
        detail: 'the undo history does not lead back to an empty drawing',
      });
    });

    it('refuses an undo stack with a step missing', () => {
      const file = fileOf(sampleState());
      (at(file, 'history').undo as unknown[]).pop();
      expect(refusalOf(file)).toStrictEqual({
        ok: false,
        check: 6,
        error: MESSAGE_DAMAGED,
        detail: 'undo step 5 cannot be reverted: stroke s4 is not the most recent stroke',
      });
    });

    it('refuses an undo stack that stops short of an empty drawing', () => {
      const file = fileOf(sampleState());
      (at(file, 'history').undo as unknown[]).shift();
      expect(refusalOf(file)).toStrictEqual({
        ok: false,
        check: 6,
        error: MESSAGE_DAMAGED,
        detail: 'the undo history does not lead back to an empty drawing',
      });
    });

    it('refuses an undo step that disagrees with the document', () => {
      const file = fileOf(sampleState());
      at(file, 'history', 'undo', 6, 'stroke', 'points', 0).x = 99;
      expect(refusalOf(file)).toStrictEqual({
        ok: false,
        check: 6,
        error: MESSAGE_DAMAGED,
        detail: 'undo step 7 cannot be reverted: stroke s5 is not the most recent stroke',
      });
    });

    it('refuses a redo step that cannot follow the saved document', () => {
      const file = fileOf(sampleState());
      at(file, 'history').redo = [{ kind: 'addStroke', stroke: stroke(9, line) }];
      expect(refusalOf(file)).toStrictEqual({
        ok: false,
        check: 6,
        error: MESSAGE_DAMAGED,
        detail: 'redo step 1 cannot be applied: stroke s9 is not the next stroke',
      });
    });

    it('refuses redo steps that are out of order', () => {
      const file = fileOf(undone(sampleState(), 3));
      const redo = at(file, 'history').redo as unknown[];
      expect(redo).toHaveLength(3);
      redo.reverse();
      expect(refusalOf(file)).toStrictEqual({
        ok: false,
        check: 6,
        error: MESSAGE_DAMAGED,
        detail: 'redo step 3 cannot be applied: stroke s5 is not the next stroke',
      });
    });

    it('refuses a redo step whose label change does not start from the saved label', () => {
      const file = fileOf(sampleState());
      at(file, 'history').redo = [
        { kind: 'setLabel', elementId: 'n1', before: 'Start', after: 'Begin' },
      ];
      expect(refusalOf(file)).toStrictEqual({
        ok: false,
        check: 6,
        error: MESSAGE_DAMAGED,
        detail: 'redo step 1 cannot be applied: the label of n1 is not the expected one',
      });
    });
  });

  describe('order of the checks', () => {
    it('reports the size of an oversized file that is not JSON either', () => {
      expect(refusal(`{${' '.repeat(MAX_FILE_BYTES)}`).check).toBe(0);
    });

    it('reports the format of a file that also has an unsupported version', () => {
      expect(refusalOf({ format: 'other', version: 3 })).toMatchObject({
        check: 2,
        error: MESSAGE_NOT_A_RESULT,
      });
      expect(refusalOf({ format: 'other', version: 0 })).toMatchObject({
        check: 2,
        error: MESSAGE_NOT_A_RESULT,
      });
    });

    it('reports a newer version before looking at a structure it cannot know', () => {
      const file = fileOf(sampleState());
      file.version = 3;
      file.layers = [];
      Reflect.deleteProperty(file, 'history');
      expect(refusalOf(file)).toMatchObject({ check: 3, error: MESSAGE_NEWER_VERSION });
      expect(refusalOf({ format: 'drawing-mermaid', version: 3 })).toMatchObject({
        check: 3,
        error: MESSAGE_NEWER_VERSION,
      });
    });

    it('reports an unsupported version before the structure', () => {
      expect(refusalOf({ format: 'drawing-mermaid', version: 0, extra: 1 })).toMatchObject({
        check: 3,
        error: MESSAGE_DAMAGED,
        detail: '"version" is not 1 or 2',
      });
      expect(refusalOf({ format: 'drawing-mermaid' })).toMatchObject({
        check: 3,
        error: MESSAGE_DAMAGED,
        detail: '"version" is not 1 or 2',
      });
    });

    it('reports the structure before the invariants and the history', () => {
      const file = fileOf(sampleState());
      at(file, 'document', 'connections', 0).to = 'n1';
      at(file, 'history').undo = [];
      at(file, 'document', 'nextIds').extra = 1;
      expect(refusalOf(file)).toMatchObject({
        check: 4,
        detail: 'document.nextIds: Unrecognized key: "extra"',
      });
    });

    it('reports the invariants before the history', () => {
      const file = fileOf(sampleState());
      at(file, 'document', 'connections', 0).to = 'n1';
      at(file, 'history').undo = [];
      expect(refusalOf(file)).toMatchObject({
        check: 5,
        detail: 'connection e1 joins a node to itself',
      });
    });
  });

  describe('whatever the input', () => {
    const deep = 100_000;

    it.each<[string, string, number]>([
      ['only spaces', '   ', 1],
      ['a single brace', '{', 1],
      ['a byte order mark before the JSON', String.fromCharCode(0xfeff) + '{}', 1],
      ['a null character', String.fromCharCode(0), 1],
      ['lists nested very deeply', '['.repeat(deep) + ']'.repeat(deep), 2],
      ['an empty object', '{}', 2],
      [
        'a field named __proto__ that holds the format',
        '{"__proto__":{"format":"drawing-mermaid"}}',
        2,
      ],
      ['only the format', '{"format":"drawing-mermaid"}', 3],
      ['only the format and version', '{"format":"drawing-mermaid","version":1}', 4],
      [
        'a field named __proto__',
        serialize(emptyState()).replace('"mermaid":null,', '"mermaid":null,"__proto__":{},'),
        4,
      ],
      [
        'lists nested very deeply inside the document',
        serialize(emptyState()).replace(
          '"strokes":[]',
          `"strokes":${'['.repeat(deep)}${']'.repeat(deep)}`,
        ),
        4,
      ],
    ])('refuses %s without throwing', (_name, text, check) => {
      let result: ParseResult | undefined;
      expect(() => {
        result = parseSavedResult(text);
      }).not.toThrow();
      expect(result).toMatchObject({ ok: false, check });
    });
  });
});
