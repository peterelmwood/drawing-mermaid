// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  emptyDocument,
  type Connection,
  type DiagramDocument,
  type DiagramNode,
  type NodeShape,
  type Stroke,
} from '../../../src/core/model';
import {
  ARROW_HALF_WIDTH,
  ARROW_LENGTH,
  ELEMENT_COLOR,
  ELEMENT_FILL,
  ELEMENT_WIDTH,
  INK_COLOR,
  INK_WIDTH,
  LABEL_BACKGROUND,
  LABEL_COLOR,
  LABEL_FONT,
  LABEL_PADDING,
  PLACEHOLDER_COLOR,
  clearLayer,
  drawDocument,
  drawInkSegment,
  fitText,
  scaleLayer,
} from '../../../src/ui/canvas/renderer';
import { box, connection, node, pts, sampleDocument, stroke } from '../../support/builders';
import {
  callsOf,
  recordingContext,
  type ContextCall,
  type RecordingContext,
} from '../../support/fakes';

const ELLIPSIS = '…';
const SIZE = { width: 800, height: 600 };

/** A document with these elements and strokes, and nothing else. */
function documentOf(parts: {
  nodes?: readonly DiagramNode[];
  connections?: readonly Connection[];
  strokes?: readonly Stroke[];
}): DiagramDocument {
  return { ...emptyDocument(), ...parts };
}

function draw(document: DiagramDocument): RecordingContext {
  const context = recordingContext();
  drawDocument(context, document, SIZE);
  return context;
}

/** One outline: what was traced from a `beginPath` on, and how it was painted. */
interface Outline {
  /** The names of the tracing calls after `beginPath`, in order. */
  readonly steps: readonly string[];
  /** The arguments of those calls. */
  readonly args: readonly (readonly unknown[])[];
  readonly fill: ContextCall | null;
  readonly stroke: ContextCall | null;
}

const TRACING = new Set(['moveTo', 'lineTo', 'quadraticCurveTo', 'rect', 'ellipse', 'closePath']);

/** Everything a context was asked to trace, split at each `beginPath`. */
function outlines(context: RecordingContext): Outline[] {
  const found: {
    steps: string[];
    args: unknown[][];
    fill: ContextCall | null;
    stroke: ContextCall | null;
  }[] = [];
  for (const call of callsOf(context)) {
    const current = found.at(-1);
    if (call.name === 'beginPath') {
      found.push({ steps: [], args: [], fill: null, stroke: null });
    } else if (current === undefined) {
      continue;
    } else if (TRACING.has(call.name)) {
      current.steps.push(call.name);
      current.args.push([...call.args]);
    } else if (call.name === 'fill') {
      current.fill = call;
    } else if (call.name === 'stroke') {
      current.stroke = call;
    }
  }
  return found;
}

/** The filled triangles, which is what an arrowhead is. */
function arrowheads(context: RecordingContext): Outline[] {
  return outlines(context).filter(
    (outline) =>
      outline.fill !== null && outline.steps.join(' ') === 'moveTo lineTo lineTo closePath',
  );
}

/** The outlines stroked as sketch ink. */
function inkOutlines(context: RecordingContext): Outline[] {
  return outlines(context).filter(
    (outline) => outline.stroke?.state.strokeStyle === INK_COLOR && outline.fill === null,
  );
}

describe('the look of the drawing', () => {
  it('is fixed', () => {
    expect({
      INK_COLOR,
      INK_WIDTH,
      ELEMENT_COLOR,
      ELEMENT_FILL,
      ELEMENT_WIDTH,
      LABEL_COLOR,
      PLACEHOLDER_COLOR,
      LABEL_BACKGROUND,
      LABEL_FONT,
      LABEL_PADDING,
      ARROW_LENGTH,
      ARROW_HALF_WIDTH,
    }).toEqual({
      INK_COLOR: '#1c2330',
      INK_WIDTH: 2.5,
      ELEMENT_COLOR: '#1f5fbf',
      ELEMENT_FILL: '#eef4fd',
      ELEMENT_WIDTH: 2,
      LABEL_COLOR: '#1c2330',
      PLACEHOLDER_COLOR: '#6b7686',
      LABEL_BACKGROUND: '#ffffff',
      LABEL_FONT: '14px system-ui, sans-serif',
      LABEL_PADDING: 8,
      ARROW_LENGTH: 12,
      ARROW_HALF_WIDTH: 5,
    });
  });
});

describe('fitText', () => {
  // The recording context measures 7 pixels for each character.
  const context = recordingContext();

  it('returns text that fits as it is', () => {
    expect(fitText(context, 'abcd', 100)).toBe('abcd');
  });

  it('returns text that only just fits as it is', () => {
    expect(fitText(context, 'abcd', 28)).toBe('abcd');
  });

  it('returns empty text as it is', () => {
    expect(fitText(context, '', 0)).toBe('');
  });

  it('cuts text that is one pixel too wide', () => {
    expect(fitText(context, 'abcd', 27)).toBe(`ab${ELLIPSIS}`);
  });

  it('cuts to the longest beginning that fits together with the ellipsis', () => {
    expect(fitText(context, 'abcdef', 28)).toBe(`abc${ELLIPSIS}`);
    expect(fitText(context, 'abcdef', 34)).toBe(`abc${ELLIPSIS}`);
    expect(fitText(context, 'abcdef', 35)).toBe(`abcd${ELLIPSIS}`);
    expect(fitText(context, 'abcdef', 41)).toBe(`abcd${ELLIPSIS}`);
  });

  it('leaves no space before the ellipsis', () => {
    expect(fitText(context, 'ab cdef', 28)).toBe(`ab${ELLIPSIS}`);
  });

  it('keeps a space that is not at the cut', () => {
    expect(fitText(context, 'a bcdef', 28)).toBe(`a b${ELLIPSIS}`);
  });

  it('does not cut a character that takes two units in half', () => {
    const face = String.fromCodePoint(0x1f600);
    expect(face).toHaveLength(2);
    // Three faces measure 42; one face and the ellipsis measure 21, a face and a half 28.
    expect(fitText(context, face.repeat(3), 28)).toBe(face + ELLIPSIS);
    expect(fitText(context, face.repeat(3), 35)).toBe(face.repeat(2) + ELLIPSIS);
  });

  it('keeps a single character when it fits with the ellipsis', () => {
    expect(fitText(context, 'abcdef', 14)).toBe(`a${ELLIPSIS}`);
  });

  it('returns only the ellipsis when not even one character fits', () => {
    expect(fitText(context, 'abcdef', 13)).toBe(ELLIPSIS);
    expect(fitText(context, 'abcdef', 0)).toBe(ELLIPSIS);
    expect(fitText(context, 'a', 6)).toBe(ELLIPSIS);
  });
});

describe('scaleLayer', () => {
  it('sets the scale to the pixel ratio and nothing else', () => {
    const context = recordingContext();
    scaleLayer(context, 2);
    expect(context.entries).toEqual([
      { kind: 'call', name: 'setTransform', args: [2, 0, 0, 2, 0, 0], state: {} },
    ]);
  });

  it('takes a ratio that is not a whole number', () => {
    const context = recordingContext();
    scaleLayer(context, 1.5);
    expect(callsOf(context, 'setTransform')[0]!.args).toEqual([1.5, 0, 0, 1.5, 0, 0]);
  });
});

describe('clearLayer', () => {
  it('clears the whole layer and nothing else', () => {
    const context = recordingContext();
    clearLayer(context, { width: 640, height: 480 });
    expect(context.entries).toEqual([
      { kind: 'call', name: 'clearRect', args: [0, 0, 640, 480], state: {} },
    ]);
  });
});

describe('drawInkSegment', () => {
  it('draws exactly one segment in the ink style', () => {
    const context = recordingContext();
    drawInkSegment(context, { x: 10, y: 20 }, { x: 30, y: 45 });

    expect(callsOf(context).map((call) => [call.name, ...call.args])).toEqual([
      ['beginPath'],
      ['moveTo', 10, 20],
      ['lineTo', 30, 45],
      ['stroke'],
    ]);
    expect(callsOf(context, 'stroke')[0]!.state).toEqual({
      strokeStyle: '#1c2330',
      lineWidth: 2.5,
      lineCap: 'round',
      lineJoin: 'round',
    });
    // The style is set before the path is begun.
    expect(callsOf(context, 'beginPath')[0]!.state).toEqual(callsOf(context, 'stroke')[0]!.state);
  });
});

describe('drawDocument', () => {
  describe('order', () => {
    it('clears the layer first', () => {
      const context = draw(sampleDocument());
      expect(context.entries[0]).toEqual({
        kind: 'call',
        name: 'clearRect',
        args: [0, 0, 800, 600],
        state: {},
      });
      expect(callsOf(context, 'clearRect')).toHaveLength(1);
    });

    it('only clears and sets up the text for an empty document', () => {
      const context = draw(emptyDocument());
      expect(callsOf(context).map((call) => call.name)).toEqual(['clearRect']);
    });

    it('draws connections, then nodes, then sketch ink on top', () => {
      const context = draw(sampleDocument());
      const all = outlines(context);
      const kinds = all.map((outline) => {
        if (outline.stroke?.state.strokeStyle === INK_COLOR) {
          return 'ink';
        }
        if (outline.steps[0] === 'rect' || outline.steps.length === 5) {
          return 'node';
        }
        return outline.fill === null ? 'line' : 'arrowhead';
      });
      expect(kinds).toEqual(['line', 'arrowhead', 'node', 'node', 'ink']);
    });

    it('draws nodes in the order they were made, so that newer ones lie on top', () => {
      const context = draw(
        documentOf({
          nodes: [
            node(1, 'rectangle', box(0, 0, 100, 50), [1]),
            node(2, 'rectangle', box(50, 20, 100, 50), [2]),
          ],
        }),
      );
      expect(callsOf(context, 'rect').map((call) => call.args)).toEqual([
        [0, 0, 100, 50],
        [50, 20, 100, 50],
      ]);
    });
  });

  describe('nodes', () => {
    const shaped = (shape: NodeShape): RecordingContext =>
      draw(documentOf({ nodes: [node(1, shape, box(100, 200, 80, 40), [1])] }));

    it('traces a rectangle as its box', () => {
      const [outline, ...others] = outlines(shaped('rectangle'));
      expect(others).toEqual([]);
      expect(outline!.steps).toEqual(['rect']);
      expect(outline!.args).toEqual([[100, 200, 80, 40]]);
    });

    it('traces a rounded rectangle with four curved corners', () => {
      // The corner radius is a quarter of the shorter side: 10.
      const [outline, ...others] = outlines(shaped('rounded'));
      expect(others).toEqual([]);
      expect(outline!.steps.map((step, i) => [step, ...outline!.args[i]!])).toEqual([
        ['moveTo', 110, 200],
        ['lineTo', 170, 200],
        ['quadraticCurveTo', 180, 200, 180, 210],
        ['lineTo', 180, 230],
        ['quadraticCurveTo', 180, 240, 170, 240],
        ['lineTo', 110, 240],
        ['quadraticCurveTo', 100, 240, 100, 230],
        ['lineTo', 100, 210],
        ['quadraticCurveTo', 100, 200, 110, 200],
        ['closePath'],
      ]);
    });

    it('rounds a tall rounded rectangle by its width', () => {
      const context = draw(documentOf({ nodes: [node(1, 'rounded', box(0, 0, 40, 80), [1])] }));
      expect(callsOf(context, 'moveTo')[0]!.args).toEqual([10, 0]);
      expect(callsOf(context, 'quadraticCurveTo')[0]!.args).toEqual([40, 0, 40, 10]);
    });

    it('traces a diamond through the middle of each side', () => {
      const [outline, ...others] = outlines(shaped('diamond'));
      expect(others).toEqual([]);
      expect(outline!.steps.map((step, i) => [step, ...outline!.args[i]!])).toEqual([
        ['moveTo', 140, 200],
        ['lineTo', 180, 220],
        ['lineTo', 140, 240],
        ['lineTo', 100, 220],
        ['closePath'],
      ]);
    });

    it('traces a hexagon with a point at the left and at the right', () => {
      // The slanted sides reach a quarter of the height into the box: 10.
      const [outline, ...others] = outlines(shaped('hexagon'));
      expect(others).toEqual([]);
      expect(outline!.steps.map((step, i) => [step, ...outline!.args[i]!])).toEqual([
        ['moveTo', 110, 200],
        ['lineTo', 170, 200],
        ['lineTo', 180, 220],
        ['lineTo', 170, 240],
        ['lineTo', 110, 240],
        ['lineTo', 100, 220],
        ['closePath'],
      ]);
    });

    it('slants a tall hexagon by its width', () => {
      const context = draw(documentOf({ nodes: [node(1, 'hexagon', box(0, 0, 40, 80), [1])] }));
      expect(callsOf(context, 'moveTo')[0]!.args).toEqual([10, 0]);
      expect(callsOf(context, 'lineTo').map((call) => call.args)).toEqual([
        [30, 0],
        [40, 40],
        [30, 80],
        [10, 80],
        [0, 40],
      ]);
    });

    it('traces a circle as the ellipse that fills its box', () => {
      const [outline, ...others] = outlines(shaped('circle'));
      expect(others).toEqual([]);
      expect(outline!.steps).toEqual(['ellipse']);
      expect(outline!.args).toEqual([[140, 220, 40, 20, 0, 0, 2 * Math.PI]]);
    });

    it.each(['rectangle', 'rounded', 'diamond', 'circle', 'hexagon'] as const)(
      'fills a %s and then outlines it in the element style',
      (shape) => {
        const context = shaped(shape);
        const [outline] = outlines(context);
        expect(outline!.fill!.state.fillStyle).toBe('#eef4fd');
        expect(outline!.stroke!.state.strokeStyle).toBe('#1f5fbf');
        expect(outline!.stroke!.state.lineWidth).toBe(2);
        const names = callsOf(context).map((call) => call.name);
        expect(names.indexOf('fill')).toBeLessThan(names.indexOf('stroke'));
        expect(callsOf(context, 'fill')).toHaveLength(1);
        expect(callsOf(context, 'stroke')).toHaveLength(1);
      },
    );

    it('shows the placeholder name of a node without a label, in the placeholder colour', () => {
      const context = shaped('rectangle');
      const texts = callsOf(context, 'fillText');
      expect(texts).toHaveLength(1);
      expect(texts[0]!.args).toEqual(['Node 1', 140, 220]);
      expect(texts[0]!.state.fillStyle).toBe('#6b7686');
    });

    it('names each node without a label after its own number', () => {
      const context = draw(
        documentOf({
          nodes: [
            node(3, 'rectangle', box(0, 0, 100, 50), [1]),
            node(12, 'circle', box(0, 100, 100, 100), [2]),
          ],
        }),
      );
      expect(callsOf(context, 'fillText').map((call) => call.args)).toEqual([
        ['Node 3', 50, 25],
        ['Node 12', 50, 150],
      ]);
    });

    it('shows the label of a labelled node in the label colour, at its centre', () => {
      const context = draw(
        documentOf({ nodes: [node(1, 'rectangle', box(100, 200, 80, 40), [1], 'Start')] }),
      );
      const texts = callsOf(context, 'fillText');
      expect(texts).toHaveLength(1);
      expect(texts[0]!.args).toEqual(['Start', 140, 220]);
      expect(texts[0]!.state.fillStyle).toBe('#1c2330');
    });

    it('writes labels centred on their place, in the label font', () => {
      const context = shaped('rectangle');
      expect(callsOf(context, 'fillText')[0]!.state).toMatchObject({
        font: '14px system-ui, sans-serif',
        textAlign: 'center',
        textBaseline: 'middle',
      });
      // The font is in force before anything is measured.
      expect(callsOf(context, 'measureText')[0]!.state.font).toBe('14px system-ui, sans-serif');
    });

    // A label of 16 characters measures 112 pixels.
    const LONG = 'abcdefghijklmnop';

    it.each([
      // 100 wide less 8 of padding on each side: 84 pixels, 11 characters and the ellipsis.
      ['rectangle', `abcdefghijk${ELLIPSIS}`],
      ['rounded', `abcdefghijk${ELLIPSIS}`],
      // Half the width: 50 pixels, 6 characters and the ellipsis.
      ['diamond', `abcdef${ELLIPSIS}`],
      // Three quarters of the width: 75 pixels, 9 characters and the ellipsis.
      ['circle', `abcdefghi${ELLIPSIS}`],
      // The width between the slanted sides, 100 less twice 15: 70 pixels, 9 and the ellipsis.
      ['hexagon', `abcdefghi${ELLIPSIS}`],
    ] as const)('cuts a long label to the room inside a %s', (shape, expected) => {
      const context = draw(documentOf({ nodes: [node(1, shape, box(0, 0, 100, 60), [1], LONG)] }));
      expect(callsOf(context, 'fillText')[0]!.args).toEqual([expected, 50, 30]);
    });

    it.each([
      // 12 characters measure 84 pixels: exactly the room in a box 100 wide.
      ['rectangle', 100, 'abcdefghijkl'],
      // 7 characters measure 49 pixels; half of 98 is 49.
      ['diamond', 98, 'abcdefg'],
      // 9 characters measure 63 pixels; three quarters of 84 is 63.
      ['circle', 84, 'abcdefghi'],
      // 10 characters measure 70 pixels; 100 less twice the inset of 15 is 70.
      ['hexagon', 100, 'abcdefghij'],
    ] as const)('leaves a label alone that just fits a %s', (shape, width, label) => {
      const context = draw(
        documentOf({ nodes: [node(1, shape, box(0, 0, width, 60), [1], label)] }),
      );
      expect(callsOf(context, 'fillText')[0]!.args[0]).toBe(label);
    });
  });

  describe('connections', () => {
    const nodes = [
      node(1, 'rectangle', box(0, 0, 100, 50), [1]),
      node(2, 'rectangle', box(300, 0, 100, 50), [2]),
    ];
    // A level line that stops short of both nodes, so it is drawn exactly as it is.
    const level = [
      { x: 120, y: 25 },
      { x: 280, y: 25 },
    ];

    const joined = (
      direction: Connection['direction'],
      path = level,
      label: string | null = null,
    ): RecordingContext =>
      draw(documentOf({ nodes, connections: [connection(1, 1, 2, direction, [3], path, label)] }));

    it('draws the line in the element style', () => {
      const [line] = outlines(joined('undirected'));
      expect(line!.steps).toEqual(['moveTo', 'lineTo']);
      expect(line!.args).toEqual([
        [120, 25],
        [280, 25],
      ]);
      expect(line!.fill).toBeNull();
      expect(line!.stroke!.state).toMatchObject({
        strokeStyle: '#1f5fbf',
        lineWidth: 2,
        lineCap: 'round',
        lineJoin: 'round',
      });
    });

    it('draws every point of a bent line', () => {
      const [line] = outlines(
        joined('undirected', [
          { x: 120, y: 25 },
          { x: 200, y: 90 },
          { x: 280, y: 25 },
        ]),
      );
      expect(line!.steps).toEqual(['moveTo', 'lineTo', 'lineTo']);
      expect(line!.args).toEqual([
        [120, 25],
        [200, 90],
        [280, 25],
      ]);
    });

    it('draws the line only between the nodes it joins', () => {
      const context = joined('undirected', [
        { x: 50, y: 25 },
        { x: 350, y: 25 },
      ]);
      const [line] = outlines(context);
      const [from, to] = line!.args as [number[], number[]];
      expect(from[0]).toBeCloseTo(100, 1);
      expect(from[1]).toBe(25);
      expect(to[0]).toBeCloseTo(300, 1);
      expect(to[1]).toBe(25);
    });

    it('draws no arrowhead on an undirected connection', () => {
      const context = joined('undirected');
      expect(arrowheads(context)).toHaveLength(0);
      // Only the two nodes are filled.
      expect(callsOf(context, 'fill')).toHaveLength(2);
    });

    it('draws one arrowhead at the "to" end of a directed connection', () => {
      const heads = arrowheads(joined('directed'));
      expect(heads).toHaveLength(1);
      // The tip is the end of the line; the base is 12 back and 5 to each side.
      expect(heads[0]!.args).toEqual([[280, 25], [268, 30], [268, 20], []]);
      expect(heads[0]!.fill!.state.fillStyle).toBe('#1f5fbf');
      expect(heads[0]!.stroke).toBeNull();
    });

    it('draws an arrowhead at both ends of a bidirectional connection', () => {
      const heads = arrowheads(joined('bidirectional'));
      expect(heads).toHaveLength(2);
      expect(heads[0]!.args).toEqual([[280, 25], [268, 30], [268, 20], []]);
      expect(heads[1]!.args).toEqual([[120, 25], [132, 20], [132, 30], []]);
      expect(heads[1]!.fill!.state.fillStyle).toBe('#1f5fbf');
    });

    it('points each arrowhead along the last piece of a bent line', () => {
      // The last piece runs 30 across and 40 down; the first runs 30 back and 40 down.
      const heads = arrowheads(
        joined('bidirectional', [
          { x: 150, y: 100 },
          { x: 120, y: 140 },
          { x: 200, y: 200 },
          { x: 230, y: 240 },
        ]),
      );
      expect(heads).toHaveLength(2);
      const flat = (head: Outline): number[] => head.args.flat() as number[];
      const expectedAtEnd = [230, 240, 218.8, 233.4, 226.8, 227.4];
      const expectedAtStart = [150, 100, 146.8, 112.6, 138.8, 106.6];
      flat(heads[0]!).forEach((value, i) => {
        expect(value).toBeCloseTo(expectedAtEnd[i]!, 6);
      });
      flat(heads[1]!).forEach((value, i) => {
        expect(value).toBeCloseTo(expectedAtStart[i]!, 6);
      });
    });

    it('puts the arrowhead where the line meets the node, not underneath it', () => {
      const heads = arrowheads(
        joined('directed', [
          { x: 50, y: 25 },
          { x: 350, y: 25 },
        ]),
      );
      expect(heads).toHaveLength(1);
      const tip = heads[0]!.args[0] as number[];
      expect(tip[0]).toBeCloseTo(300, 1);
      expect(tip[1]).toBe(25);
    });

    it('draws no arrowhead on a connection without a line', () => {
      expect(arrowheads(joined('bidirectional', [{ x: 200, y: 25 }]))).toHaveLength(0);
      expect(arrowheads(joined('directed', []))).toHaveLength(0);
      const spot = { x: 200, y: 25 };
      expect(arrowheads(joined('bidirectional', [spot, spot]))).toHaveLength(0);
    });

    it('writes nothing for a connection without a label', () => {
      const context = draw(
        documentOf({ connections: [connection(1, 1, 2, 'directed', [3], level)] }),
      );
      expect(callsOf(context, 'fillText')).toHaveLength(0);
      expect(callsOf(context, 'fillRect')).toHaveLength(0);
    });

    it('writes a label on a background at the middle of the line', () => {
      const context = draw(
        documentOf({ connections: [connection(1, 1, 2, 'directed', [3], level, 'yes')] }),
      );
      // "yes" measures 21 pixels; with 8 of padding the background is 29 wide and 20 high.
      const backgrounds = callsOf(context, 'fillRect');
      expect(backgrounds).toHaveLength(1);
      expect(backgrounds[0]!.args).toEqual([185.5, 15, 29, 20]);
      expect(backgrounds[0]!.state.fillStyle).toBe('#ffffff');

      const texts = callsOf(context, 'fillText');
      expect(texts).toHaveLength(1);
      expect(texts[0]!.args).toEqual(['yes', 200, 25]);
      expect(texts[0]!.state.fillStyle).toBe('#1c2330');

      const names = callsOf(context).map((call) => call.name);
      expect(names.indexOf('fillRect')).toBeLessThan(names.indexOf('fillText'));
    });

    it('puts the label halfway along a bent line', () => {
      // 100 across and then 200 down: halfway is 50 down the second piece.
      const context = draw(
        documentOf({
          connections: [
            connection(
              1,
              1,
              2,
              'undirected',
              [3],
              [
                { x: 100, y: 100 },
                { x: 200, y: 100 },
                { x: 200, y: 300 },
              ],
              'no',
            ),
          ],
        }),
      );
      expect(callsOf(context, 'fillText')[0]!.args).toEqual(['no', 200, 150]);
      expect(callsOf(context, 'fillRect')[0]!.args).toEqual([189, 140, 22, 20]);
    });

    it('draws the label over the arrowheads', () => {
      const context = joined('bidirectional', level, 'yes');
      const names = callsOf(context).map((call) => call.name);
      expect(names.indexOf('fillRect')).toBeGreaterThan(names.lastIndexOf('closePath'));
      expect(names.indexOf('fillRect')).toBeLessThan(names.indexOf('rect'));
    });
  });

  describe('sketch ink', () => {
    it('draws a stroke that is not converted as ink, point by point', () => {
      const context = draw(documentOf({ strokes: [stroke(1, pts([10, 10], [20, 15], [30, 40]))] }));
      const ink = inkOutlines(context);
      expect(ink).toHaveLength(1);
      expect(ink[0]!.steps).toEqual(['moveTo', 'lineTo', 'lineTo']);
      expect(ink[0]!.args).toEqual([
        [10, 10],
        [20, 15],
        [30, 40],
      ]);
      expect(ink[0]!.stroke!.state).toMatchObject({
        strokeStyle: '#1c2330',
        lineWidth: 2.5,
        lineCap: 'round',
        lineJoin: 'round',
      });
    });

    it('draws each sketch stroke on its own', () => {
      const context = draw(
        documentOf({
          strokes: [stroke(1, pts([10, 10], [20, 15])), stroke(2, pts([50, 50], [60, 70]))],
        }),
      );
      expect(inkOutlines(context).map((outline) => outline.args)).toEqual([
        [
          [10, 10],
          [20, 15],
        ],
        [
          [50, 50],
          [60, 70],
        ],
      ]);
      expect(callsOf(context, 'stroke')).toHaveLength(2);
    });

    it('does not draw converted strokes as ink', () => {
      // Strokes 1 to 4 became two nodes and a connection; only stroke 5 is still a sketch.
      const document = sampleDocument();
      const ink = inkOutlines(draw(document));
      expect(ink).toHaveLength(1);
      expect(ink[0]!.args).toEqual(document.strokes[4]!.points.map((point) => [point.x, point.y]));
    });

    it('draws a held stroke as ink', () => {
      const held = stroke(1, pts([10, 10], [20, 15]), true);
      const ink = inkOutlines(draw(documentOf({ strokes: [held] })));
      expect(ink).toHaveLength(1);
      expect(ink[0]!.args).toEqual([
        [10, 10],
        [20, 15],
      ]);
    });

    it('draws no ink when every stroke is converted', () => {
      const document = sampleDocument();
      const converted = { ...document, strokes: document.strokes.slice(0, 4) };
      expect(inkOutlines(draw(converted))).toHaveLength(0);
    });
  });
});
