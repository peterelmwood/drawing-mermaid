// A large drawing for the performance budgets (plan, Performance budgets PB-1 to PB-4):
// 100 converted elements, and as many further strokes as asked for that are not converted.

import { generateMermaid } from '../../src/core/mermaid';
import { perform, type EditState } from '../../src/core/model';
import { recognize } from '../../src/core/recognition';
import { drawn, unwrap } from './builders';
import {
  createRng,
  sketchDiamond,
  sketchEllipse,
  sketchLine,
  sketchRectangle,
  sketchRounded,
  sketchScribble,
  type RawStroke,
  type Rng,
} from './sketch';

export interface LargeDrawingOptions {
  /** Size of everything relative to the default layout, which is about 1500 px wide. */
  readonly scale?: number;
  /** How many strokes to add after the converted elements, left unconverted. */
  readonly pending: number;
  /**
   * What the unconverted strokes are: `mixed` is a fifth shapes, a fifth lines between them
   * and the rest scribbles, which is what a conversion pass has to work hardest on;
   * `scribbles` is ink that no pass will ever convert.
   */
  readonly kind: 'mixed' | 'scribbles';
}

const COLUMNS = 10;
/** A steady hand, so that the fixture is recognized the same way every time. */
const HAND = { jitter: 0.3 };

function shapeAt(rng: Rng, index: number, x: number, y: number, w: number, h: number): RawStroke[] {
  const box = { x, y, width: w, height: h };
  switch (index % 4) {
    case 0:
      return sketchRectangle(rng, box, HAND);
    case 1:
      return sketchEllipse(rng, box, HAND);
    case 2:
      return sketchDiamond(rng, box, HAND);
    default:
      return sketchRounded(rng, box, Math.min(w, h) / 4, HAND);
  }
}

/** `count` shapes on a grid, and lines joining neighbours along each row until `links` are drawn. */
function grid(
  rng: Rng,
  scale: number,
  top: number,
  count: number,
  links: number,
): { shapes: RawStroke[]; lines: RawStroke[] } {
  const cell = { width: 150 * scale, height: 110 * scale };
  const box = { width: 100 * scale, height: 60 * scale };
  const shapes: RawStroke[] = [];
  const lines: RawStroke[] = [];
  for (let index = 0; index < count; index++) {
    const column = index % COLUMNS;
    const row = Math.floor(index / COLUMNS);
    const x = 20 * scale + column * cell.width;
    const y = top + row * cell.height;
    shapes.push(...shapeAt(rng, index, x, y, box.width, box.height));
    if (column < COLUMNS - 1 && index + 1 < count && lines.length < links) {
      // From just inside this shape's right edge to just inside the next one's left edge.
      const middle = y + box.height / 2;
      lines.push(
        ...sketchLine(
          rng,
          { x: x + box.width - 2 * scale, y: middle },
          { x: x + cell.width + 2 * scale, y: middle },
          HAND,
        ),
      );
    }
  }
  return { shapes, lines };
}

function scribbles(rng: Rng, scale: number, top: number, count: number): RawStroke[] {
  const strokes: RawStroke[] = [];
  for (let index = 0; index < count; index++) {
    const column = index % 25;
    const row = Math.floor(index / 25);
    strokes.push(
      ...sketchScribble(
        rng,
        { x: (40 + column * 58) * scale, y: top + row * 34 * scale },
        36 * scale,
        HAND,
      ),
    );
  }
  return strokes;
}

/**
 * A session in which exactly `nodes` shapes and `links` lines between them have been drawn and
 * converted, laid out ten to a row. There can be at most nine links for every ten nodes.
 */
export function convertedDiagram(nodes: number, links: number, scale = 1): EditState {
  return converted(createRng(20261206), nodes, links, scale);
}

function converted(rng: Rng, nodes: number, links: number, scale: number): EditState {
  const first = grid(rng, scale, 20 * scale, nodes, links);
  const state = drawn([...first.shapes, ...first.lines]);
  const conversion = recognize(state.document);
  if (conversion === null) {
    throw new Error('the large drawing was not recognized at all');
  }
  const result = unwrap(perform(state, conversion));
  const found = result.document;
  if (found.nodes.length !== nodes || found.connections.length !== links) {
    throw new Error(
      `the drawing should have ${nodes} nodes and ${links} connections, but has ${found.nodes.length} and ${found.connections.length}`,
    );
  }
  return result;
}

/**
 * A session with exactly 60 nodes and 40 connections already converted, followed by
 * `pending` strokes that have been drawn but not converted.
 */
export function largeDrawing(options: LargeDrawingOptions): EditState {
  const scale = options.scale ?? 1;
  const rng = createRng(20261206);
  const state = converted(rng, 60, 40, scale);

  const below = (20 + 6 * 110 + 30) * scale;
  let more: RawStroke[];
  if (options.kind === 'scribbles') {
    more = scribbles(rng, scale, below, options.pending);
  } else {
    const shapes = Math.floor(options.pending / 5);
    const second = grid(rng, scale, below, shapes, shapes);
    const rows = Math.ceil(shapes / COLUMNS);
    const used = second.shapes.length + second.lines.length;
    more = [
      ...second.shapes,
      ...second.lines,
      ...scribbles(rng, scale, below + (rows * 110 + 30) * scale, options.pending - used),
    ];
  }
  return drawn(more.slice(0, options.pending), state);
}

/**
 * What might be drawn next on a large drawing: a shape in free space, a line down from one of
 * the first converted nodes to the node below it, and two scribbles. Each `turn` gives
 * different strokes in a different place (turns 0 to 39 are valid).
 */
export function nextStrokes(turn: number, scale = 1): RawStroke[] {
  const rng = createRng(9000 + turn);
  const column = turn % COLUMNS;
  const row = Math.floor(turn / COLUMNS);
  const x = (20 + column * 150) * scale;
  const y = (20 + row * 110) * scale;
  const free = 1600 * scale;
  return [
    ...shapeAt(rng, turn, x, free, 100 * scale, 60 * scale),
    ...sketchLine(
      rng,
      { x: x + 50 * scale, y: y + 58 * scale },
      { x: x + 50 * scale, y: y + 112 * scale },
      HAND,
    ),
    ...scribbles(rng, scale, free + 100 * scale, 2),
  ];
}

/** One conversion pass as the app runs it: recognize, apply, and generate the Mermaid text. */
export function conversionPass(state: EditState): { state: EditState; text: string | null } {
  const command = recognize(state.document);
  const next = command === null ? state : unwrap(perform(state, command));
  return { state: next, text: generateMermaid(next.document) };
}
