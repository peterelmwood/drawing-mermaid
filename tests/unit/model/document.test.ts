import { describe, expect, it } from 'vitest';
import {
  convertedStrokeIds,
  eligibleStrokes,
  emptyDocument,
  findElement,
  isValidLabel,
  nextStrokeId,
  sketchStrokes,
  strokeProblem,
  structuralEqual,
  validateDocument,
  type Conversion,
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
} from '../../support/builders';

type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };

/** A deep copy of the sample document that a test may edit freely. */
function editable(): Mutable<DiagramDocument> {
  return structuredClone(sampleDocument()) as Mutable<DiagramDocument>;
}

function problemAfter(edit: (document: Mutable<DiagramDocument>) => void): string {
  const document = editable();
  edit(document);
  return errorOf(validateDocument(document));
}

describe('emptyDocument', () => {
  it('has nothing in it and every counter at 1', () => {
    expect(emptyDocument()).toEqual({
      strokes: [],
      nodes: [],
      connections: [],
      conversions: [],
      nextIds: { stroke: 1, node: 1, connection: 1, conversion: 1 },
    });
  });

  it('is valid', () => {
    expect(validateDocument(emptyDocument()).ok).toBe(true);
  });
});

describe('isValidLabel', () => {
  it('accepts no label and ordinary text', () => {
    expect(isValidLabel(null)).toBe(true);
    expect(isValidLabel('a')).toBe(true);
    expect(isValidLabel('Is it valid?')).toBe(true);
  });

  it('accepts up to 100 characters and no more', () => {
    expect(isValidLabel('x'.repeat(100))).toBe(true);
    expect(isValidLabel('x'.repeat(101))).toBe(false);
  });

  it('rejects empty text', () => {
    expect(isValidLabel('')).toBe(false);
  });

  it('rejects text with space at either end', () => {
    expect(isValidLabel(' a')).toBe(false);
    expect(isValidLabel('a ')).toBe(false);
  });

  it('rejects line breaks, tabs and other control characters', () => {
    expect(isValidLabel('a\nb')).toBe(false);
    expect(isValidLabel('a\rb')).toBe(false);
    expect(isValidLabel('a\tb')).toBe(false);
    expect(isValidLabel(`a${String.fromCharCode(0x7f)}b`)).toBe(false);
    expect(isValidLabel(`a${String.fromCharCode(0x2028)}b`)).toBe(false);
    expect(isValidLabel(`a${String.fromCharCode(0x2029)}b`)).toBe(false);
  });
});

describe('stroke queries', () => {
  it('lists the strokes that elements were converted from', () => {
    expect([...convertedStrokeIds(sampleDocument())].sort()).toEqual(['s1', 's2', 's3', 's4']);
    expect(convertedStrokeIds(emptyDocument()).size).toBe(0);
  });

  it('treats unconverted, unheld strokes as eligible', () => {
    expect(eligibleStrokes(sampleDocument()).map((s) => s.id)).toEqual(['s5']);
  });

  it('does not treat held strokes as eligible, but still shows them as sketch', () => {
    const document: DiagramDocument = {
      ...emptyDocument(),
      strokes: [stroke(1, pts([0, 0], [5, 5]), true), stroke(2, pts([0, 0], [5, 5]))],
      nextIds: { stroke: 3, node: 1, connection: 1, conversion: 1 },
    };
    expect(eligibleStrokes(document).map((s) => s.id)).toEqual(['s2']);
    expect(sketchStrokes(document).map((s) => s.id)).toEqual(['s1', 's2']);
  });

  it('shows only unconverted strokes as sketch', () => {
    expect(sketchStrokes(sampleDocument()).map((s) => s.id)).toEqual(['s5']);
  });

  it('knows the id of the next stroke', () => {
    expect(nextStrokeId(sampleDocument())).toBe('s6');
    expect(nextStrokeId(emptyDocument())).toBe('s1');
  });
});

describe('findElement', () => {
  it('finds a node', () => {
    const found = findElement(sampleDocument(), 'n2');
    expect(found?.kind).toBe('node');
    expect(found?.element.id).toBe('n2');
  });

  it('finds a connection', () => {
    const found = findElement(sampleDocument(), 'e1');
    expect(found?.kind).toBe('connection');
    expect(found?.element.id).toBe('e1');
  });

  it('finds nothing for an unknown id or a stroke id', () => {
    expect(findElement(sampleDocument(), 'n9')).toBeNull();
    expect(findElement(sampleDocument(), 's1')).toBeNull();
  });
});

describe('strokeProblem', () => {
  it('accepts a stroke of two or more finite points with non-decreasing times', () => {
    expect(strokeProblem(stroke(1, pts([0, 0], [1, 1])))).toBeNull();
    expect(
      strokeProblem(
        stroke(1, [
          { x: 0, y: 0, t: 0 },
          { x: 1, y: 1, t: 0 },
          { x: 2, y: 2, t: 5 },
        ]),
      ),
    ).toBeNull();
  });

  it('rejects fewer than two points', () => {
    expect(strokeProblem(stroke(4, pts([0, 0])))).toBe('stroke s4 has fewer than 2 points');
  });

  it('rejects coordinates that are not finite', () => {
    const message = 'stroke s1 has a point that is not finite';
    expect(strokeProblem(stroke(1, [...pts([0, 0]), { x: NaN, y: 0, t: 1 }]))).toBe(message);
    expect(strokeProblem(stroke(1, [...pts([0, 0]), { x: 0, y: Infinity, t: 1 }]))).toBe(message);
  });

  it('rejects times that are negative, not finite, or go backwards', () => {
    const message = 'stroke s1 has a time that is negative or goes backwards';
    const at = (...times: number[]) =>
      stroke(
        1,
        times.map((t, i) => ({ x: i, y: i, t })),
      );
    expect(strokeProblem(at(-1, 5))).toBe(message);
    expect(strokeProblem(at(0, NaN))).toBe(message);
    expect(strokeProblem(at(0, 9, 8))).toBe(message);
  });
});

describe('validateDocument', () => {
  it('accepts the sample document and returns it', () => {
    const document = sampleDocument();
    const result = validateDocument(document);
    expect(result).toEqual({ ok: true, value: document });
  });

  it('accepts ids with gaps, as long as they increase', () => {
    const document = editable();
    document.strokes[4]!.id = 's9';
    document.nextIds.stroke = 10;
    expect(validateDocument(document).ok).toBe(true);
  });

  describe('invariant 1: ids', () => {
    it('rejects an id of the wrong kind', () => {
      expect(problemAfter((d) => (d.strokes[0]!.id = 'n1'))).toBe('"n1" is not a stroke id');
      expect(problemAfter((d) => (d.nodes[0]!.id = 'x'))).toBe('"x" is not a node id');
      expect(problemAfter((d) => (d.connections[0]!.id = 'n1'))).toBe(
        '"n1" is not a connection id',
      );
      expect(problemAfter((d) => (d.conversions[0]!.id = 'e1'))).toBe(
        '"e1" is not a conversion id',
      );
    });

    it('rejects duplicate ids', () => {
      expect(problemAfter((d) => (d.strokes[1]!.id = 's1'))).toBe(
        'stroke ids are not unique and increasing at s1',
      );
    });

    it('rejects ids that are out of order', () => {
      expect(
        problemAfter((d) => {
          d.nodes.reverse();
        }),
      ).toBe('node ids are not unique and increasing at n1');
    });
  });

  describe('invariant 7: counters', () => {
    it('rejects a counter that is not greater than every used number', () => {
      expect(problemAfter((d) => (d.nextIds.stroke = 5))).toBe(
        'the next stroke number is not greater than every used stroke number',
      );
      expect(problemAfter((d) => (d.nextIds.node = 2))).toBe(
        'the next node number is not greater than every used node number',
      );
      expect(problemAfter((d) => (d.nextIds.connection = 1))).toBe(
        'the next connection number is not greater than every used connection number',
      );
      expect(problemAfter((d) => (d.nextIds.conversion = 2))).toBe(
        'the next conversion number is not greater than every used conversion number',
      );
    });

    it('rejects counters that are zero or not whole numbers', () => {
      const document = {
        ...emptyDocument(),
        nextIds: { stroke: 0, node: 1, connection: 1, conversion: 1 },
      };
      expect(errorOf(validateDocument(document))).toBe(
        'the next stroke number is not greater than every used stroke number',
      );
      expect(problemAfter((d) => (d.nextIds.node = 3.5))).toBe(
        'the next node number is not greater than every used node number',
      );
    });
  });

  describe('field rules', () => {
    it('rejects an invalid stroke', () => {
      expect(problemAfter((d) => (d.strokes[2]!.points = pts([0, 0])))).toBe(
        'stroke s3 has fewer than 2 points',
      );
    });

    it.each(['rectangle', 'rounded', 'diamond', 'circle', 'hexagon'])(
      'accepts the node shape %s',
      (shape) => {
        const document = editable();
        (document.nodes[0]!.shape as string) = shape;
        expect(validateDocument(document).ok).toBe(true);
      },
    );

    it('rejects an unknown node shape', () => {
      expect(problemAfter((d) => ((d.nodes[0]!.shape as string) = 'star'))).toBe(
        'node n1 has an unknown shape',
      );
    });

    it('rejects node bounds that are empty, negative or not finite', () => {
      const message = 'node n2 has invalid bounds';
      expect(problemAfter((d) => (d.nodes[1]!.bounds.width = 0))).toBe(message);
      expect(problemAfter((d) => (d.nodes[1]!.bounds.height = 0))).toBe(message);
      expect(problemAfter((d) => (d.nodes[1]!.bounds.width = -5))).toBe(message);
      expect(problemAfter((d) => (d.nodes[1]!.bounds.x = NaN))).toBe(message);
      expect(problemAfter((d) => (d.nodes[1]!.bounds.y = Infinity))).toBe(message);
    });

    it('rejects an invalid node label', () => {
      expect(problemAfter((d) => (d.nodes[0]!.label = ''))).toBe('node n1 has an invalid label');
    });

    it('rejects a node with no strokes', () => {
      expect(problemAfter((d) => (d.nodes[0]!.strokeIds = []))).toBe('node n1 has no strokes');
    });

    it('rejects an unknown connection direction', () => {
      expect(problemAfter((d) => ((d.connections[0]!.direction as string) = 'sideways'))).toBe(
        'connection e1 has an unknown direction',
      );
    });

    it('rejects an invalid connection label', () => {
      expect(problemAfter((d) => (d.connections[0]!.label = ' x'))).toBe(
        'connection e1 has an invalid label',
      );
    });

    it('rejects a connection path that is too short or not finite', () => {
      const message = 'connection e1 has an invalid path';
      expect(problemAfter((d) => (d.connections[0]!.path = [{ x: 0, y: 0 }]))).toBe(message);
      expect(problemAfter((d) => (d.connections[0]!.path[1]!.x = NaN))).toBe(message);
      expect(problemAfter((d) => (d.connections[0]!.path[0]!.y = Infinity))).toBe(message);
    });

    it('rejects a connection with no strokes', () => {
      expect(problemAfter((d) => (d.connections[0]!.strokeIds = []))).toBe(
        'connection e1 has no strokes',
      );
    });
  });

  describe('invariant 2: references', () => {
    it('rejects a connection to a node that does not exist', () => {
      const message = 'connection e1 refers to a node that does not exist';
      expect(problemAfter((d) => (d.connections[0]!.from = 'n9'))).toBe(message);
      expect(problemAfter((d) => (d.connections[0]!.to = 'n9'))).toBe(message);
    });

    it('rejects an element whose stroke does not exist', () => {
      expect(problemAfter((d) => (d.nodes[0]!.strokeIds = ['s99']))).toBe(
        'n1 refers to a stroke that does not exist',
      );
    });

    it('rejects a conversion whose element does not exist', () => {
      expect(problemAfter((d) => d.conversions[0]!.nodeIds.push('n9'))).toBe(
        'conversion c1 refers to an element that does not exist',
      );
    });

    it('rejects a conversion that lists an element under the wrong kind', () => {
      expect(
        problemAfter((d) => {
          d.conversions[1]!.nodeIds = ['e1'];
          d.conversions[1]!.connectionIds = [];
        }),
      ).toBe('conversion c2 refers to an element that does not exist');
      expect(
        problemAfter((d) => {
          d.conversions[0]!.nodeIds = ['n1'];
          d.conversions[0]!.connectionIds = ['n2'];
        }),
      ).toBe('conversion c1 refers to an element that does not exist');
    });
  });

  it('invariant 3: rejects a stroke that belongs to more than one element', () => {
    expect(problemAfter((d) => (d.nodes[1]!.strokeIds = ['s1']))).toBe(
      'stroke s1 belongs to more than one element',
    );
    expect(problemAfter((d) => (d.nodes[0]!.strokeIds = ['s1', 's1']))).toBe(
      'stroke s1 belongs to more than one element',
    );
  });

  describe('invariants 4a to 4d: conversions', () => {
    /** The sample document after stroke s5 joined connection e1 as a late arrowhead (c3). */
    function amended(): Mutable<DiagramDocument> {
      const document = editable();
      document.connections[0]!.strokeIds = ['s3', 's4', 's5'];
      document.conversions.push(conversion(3, [5], [], [], [1]) as Mutable<Conversion>);
      document.nextIds.conversion = 4;
      return document;
    }

    function amendedProblemAfter(change: (document: Mutable<DiagramDocument>) => void): string {
      const document = amended();
      change(document);
      return errorOf(validateDocument(document));
    }

    it('accepts a document of the first version: no conversion amends anything', () => {
      const document = sampleDocument();
      expect(document.conversions.every((c) => c.amendedConnectionIds.length === 0)).toBe(true);
      expect(validateDocument(document).ok).toBe(true);
    });

    it('accepts a conversion that only added a stroke to an earlier connection', () => {
      expect(validateDocument(amended())).toEqual({ ok: true, value: amended() });
    });

    it('rejects a conversion that neither created nor amended anything', () => {
      expect(
        problemAfter((d) => {
          d.conversions.push(conversion(3, [], []) as Mutable<Conversion>);
          d.nextIds.conversion = 4;
        }),
      ).toBe('conversion c3 created or amended no elements');
    });

    it('4a: rejects an element created by two conversions', () => {
      expect(
        problemAfter((d) => {
          d.conversions[1]!.nodeIds = ['n1'];
          d.conversions[1]!.strokeIds = ['s1', 's3', 's4'];
        }),
      ).toBe('n1 appears in more than one conversion');
    });

    it('4a: rejects an element created by no conversion', () => {
      expect(
        problemAfter((d) => {
          d.conversions[0]!.nodeIds = ['n1'];
          d.conversions[0]!.strokeIds = ['s1'];
        }),
      ).toBe('n2 does not appear in any conversion');
      // Amending a connection does not create it.
      expect(
        amendedProblemAfter((d) => {
          d.conversions[1]!.connectionIds = [];
          d.conversions[1]!.nodeIds = [];
          d.conversions[1]!.strokeIds = [];
          d.conversions[0]!.strokeIds = ['s1', 's2'];
          d.conversions.splice(1, 1);
          d.conversions[1]!.id = 'c2';
          d.conversions[1]!.strokeIds = ['s3', 's4', 's5'];
          d.nextIds.conversion = 3;
        }),
      ).toBe('conversion c2 amends e1, which no earlier conversion created');
    });

    it('4b: rejects an amended connection that no earlier conversion created', () => {
      const message = 'conversion c3 amends e9, which no earlier conversion created';
      expect(amendedProblemAfter((d) => (d.conversions[2]!.amendedConnectionIds = ['e9']))).toBe(
        message,
      );
      // A node id is not a connection, even though an earlier conversion created it.
      expect(amendedProblemAfter((d) => (d.conversions[2]!.amendedConnectionIds = ['n1']))).toBe(
        'conversion c3 amends n1, which no earlier conversion created',
      );
    });

    it('4b: rejects a conversion that amends a connection it created itself', () => {
      expect(
        problemAfter((d) => {
          d.conversions[1]!.amendedConnectionIds = ['e1'];
        }),
      ).toBe('conversion c2 amends e1, which no earlier conversion created');
    });

    it('4b: rejects amended connections listed twice or out of order', () => {
      const twoLinks = (): Mutable<DiagramDocument> => {
        const document = amended();
        // A second connection e2 (strokes s6 and s7): c3 creates it from s6, and c4 then adds
        // s5 to e1 and s7 to e2.
        document.strokes.push(structuredClone(stroke(6, pts([0, 0], [5, 5]))) as never);
        document.strokes.push(structuredClone(stroke(7, pts([0, 0], [5, 5]))) as never);
        document.connections.push(
          structuredClone(connection(2, 2, 1, 'undirected', [6, 7])) as never,
        );
        document.conversions[2] = conversion(3, [6], [], [2]) as Mutable<Conversion>;
        document.conversions.push(conversion(4, [5, 7], [], [], [1, 2]) as Mutable<Conversion>);
        document.nextIds = { stroke: 8, node: 3, connection: 3, conversion: 5 };
        return document;
      };
      expect(validateDocument(twoLinks()).ok).toBe(true);
      const message = 'conversion c4 does not list its amended connections once each, in order';
      const reordered = twoLinks();
      reordered.conversions[3]!.amendedConnectionIds = ['e2', 'e1'];
      expect(errorOf(validateDocument(reordered))).toBe(message);
      const twice = twoLinks();
      twice.conversions[3]!.amendedConnectionIds = ['e1', 'e1'];
      expect(errorOf(validateDocument(twice))).toBe(message);
    });

    it('4c: rejects a stroke of an element that no conversion lists', () => {
      expect(amendedProblemAfter((d) => (d.connections[0]!.strokeIds = ['s3', 's4']))).toBe(
        'conversion c3 lists stroke s5, which belongs to none of its elements',
      );
      expect(
        problemAfter((d) => {
          d.nodes[0]!.strokeIds = ['s1', 's5'];
        }),
      ).toBe('stroke s5 of n1 is not listed by any conversion');
    });

    it('4c: rejects a stroke listed twice, by one conversion or by two', () => {
      const message = 'stroke s1 is listed by more than one conversion, or twice by one';
      expect(problemAfter((d) => (d.conversions[0]!.strokeIds = ['s1', 's1', 's2']))).toBe(message);
      expect(amendedProblemAfter((d) => (d.conversions[2]!.strokeIds = ['s5', 's4']))).toBe(
        'stroke s4 is listed by more than one conversion, or twice by one',
      );
    });

    it('4c: rejects a listed stroke that belongs to no element', () => {
      expect(problemAfter((d) => (d.conversions[0]!.strokeIds = ['s1', 's2', 's5']))).toBe(
        'conversion c1 lists stroke s5, which belongs to none of its elements',
      );
    });

    it('4d: rejects a listed stroke of an element the conversion neither created nor amended', () => {
      expect(
        problemAfter((d) => {
          d.conversions[0]!.strokeIds = ['s1', 's2', 's3'];
          d.conversions[1]!.strokeIds = ['s4'];
        }),
      ).toBe('conversion c1 lists stroke s3, which belongs to none of its elements');
    });

    it('4d: rejects a created element or an amended connection without a stroke of the conversion', () => {
      expect(problemAfter((d) => (d.conversions[0]!.strokeIds = ['s1']))).toBe(
        'conversion c1 lists no stroke for one of its elements',
      );
      expect(
        amendedProblemAfter((d) => {
          // c3 says it amended e1, but the stroke it lists went to a node it also created.
          d.connections[0]!.strokeIds = ['s3', 's4'];
          d.nodes.push(structuredClone(node(3, 'circle', box(0, 400, 50, 50), [5])) as never);
          d.conversions[2]!.nodeIds = ['n3'];
          d.nextIds.node = 4;
        }),
      ).toBe('conversion c3 lists no stroke for one of its elements');
    });

    it('accepts conversion strokes in any order', () => {
      const document = editable();
      document.conversions[0]!.strokeIds = ['s2', 's1'];
      expect(validateDocument(document).ok).toBe(true);
    });
  });

  it('invariant 5: rejects an element that uses a held stroke', () => {
    expect(problemAfter((d) => (d.strokes[0]!.held = true))).toBe('n1 uses the held stroke s1');
  });

  it('invariant 6: rejects a connection from a node to itself', () => {
    expect(problemAfter((d) => (d.connections[0]!.to = 'n1'))).toBe(
      'connection e1 joins a node to itself',
    );
  });

  it('accepts a held stroke that no element uses', () => {
    const document = editable();
    document.strokes[4]!.held = true;
    expect(validateDocument(document).ok).toBe(true);
  });

  it('accepts labels on nodes and connections', () => {
    const document: DiagramDocument = {
      ...sampleDocument(),
      nodes: [
        node(1, 'rectangle', box(0, 0, 100, 50), [1], 'Start'),
        node(2, 'diamond', box(0, 200, 100, 80), [2]),
      ],
      connections: [connection(1, 1, 2, 'directed', [3, 4], undefined, 'yes')],
    };
    expect(validateDocument(document).ok).toBe(true);
  });
});

describe('structuralEqual', () => {
  it('compares primitives by value', () => {
    expect(structuralEqual(1, 1)).toBe(true);
    expect(structuralEqual('a', 'a')).toBe(true);
    expect(structuralEqual(null, null)).toBe(true);
    expect(structuralEqual(1, 2)).toBe(false);
    expect(structuralEqual(1, '1')).toBe(false);
    expect(structuralEqual(null, undefined)).toBe(false);
    expect(structuralEqual(null, {})).toBe(false);
    expect(structuralEqual({}, null)).toBe(false);
    expect(structuralEqual(0, null)).toBe(false);
  });

  it('compares arrays item by item', () => {
    expect(structuralEqual([1, [2, 3]], [1, [2, 3]])).toBe(true);
    expect(structuralEqual([1, 2], [1, 2, 3])).toBe(false);
    expect(structuralEqual([1, 2, 3], [1, 2])).toBe(false);
    expect(structuralEqual([1, 2], [1, 3])).toBe(false);
    expect(structuralEqual([], [])).toBe(true);
  });

  it('compares objects by their keys and values, in any key order', () => {
    expect(structuralEqual({ a: 1, b: { c: [1] } }, { b: { c: [1] }, a: 1 })).toBe(true);
    expect(structuralEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(structuralEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(structuralEqual({ a: 1, b: 2 }, { a: 1 })).toBe(false);
    expect(structuralEqual({ a: undefined }, { b: undefined })).toBe(false);
  });

  it('does not confuse arrays with objects', () => {
    expect(structuralEqual([], {})).toBe(false);
    expect(structuralEqual({}, [])).toBe(false);
    expect(structuralEqual({ 0: 'a', length: 1 }, ['a'])).toBe(false);
  });

  it('treats the same object as equal to itself', () => {
    const value = { a: [1, 2] };
    expect(structuralEqual(value, value)).toBe(true);
  });
});
