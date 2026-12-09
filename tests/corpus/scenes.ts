// The diagrams the accuracy corpus is made of. `npm run corpus:generate` draws each one with
// a seeded simulated hand and writes it to tests/corpus/sketches/. Add a scene here, run the
// generator, and the accuracy gate picks it up.

import type { Vec } from '../../src/core/geometry';
import { head, ink, link, shape, type Scene } from '../support/scene';
import {
  sketchHexagon,
  sketchLine,
  sketchPolygon,
  sketchRectangle,
  sketchScribble,
  trace,
  type RawStroke,
  type Rng,
} from '../support/sketch';

const closedLoop = (rng: Rng, corners: readonly (readonly [number, number])[]): RawStroke[] => {
  const points = corners.map(([x, y]) => ({ x, y }));
  return [trace(rng, [...points, points[0]!])];
};

/** The corners of a regular polygon about (cx, cy), the first at the top. */
const regular = (sides: number, cx: number, cy: number, radius: number) =>
  Array.from({ length: sides }, (_, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / sides;
    return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
  });

/**
 * A rectangle drawn with one stroke per side and its top side twice, for a scene in which the
 * two strokes of the top side come before a pause and the other sides after it. `pair` draws
 * all of it and hands out the two; `rest` hands out the others.
 */
const topSideTwice = (box: { x: number; y: number; width: number; height: number }) => {
  let others: RawStroke[] = [];
  return {
    pair: (rng: Rng): RawStroke[] => {
      const [top, right, bottom, left, again] = sketchRectangle(rng, box, {
        strokes: 4,
        retrace: 0,
      });
      others = [right!, bottom!, left!];
      return [top!, again!];
    },
    rest: (): RawStroke[] => others,
  };
};
const ACROSS_PAUSE = topSideTwice({ x: 90, y: 80, width: 150, height: 80 });

/** Where a point of an upright figure lies once the figure is turned about `pivot`. */
const turnedPoint = (x: number, y: number, pivot: Vec, degrees: number): Vec => {
  const angle = (degrees * Math.PI) / 180;
  const dx = x - pivot.x;
  const dy = y - pivot.y;
  return {
    x: pivot.x + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: pivot.y + dx * Math.sin(angle) + dy * Math.cos(angle),
  };
};

export const SCENES: readonly Scene[] = [
  // --- One shape, drawn in one stroke ---
  {
    name: 'rectangle',
    description: 'A rectangle drawn in one stroke.',
    passes: [[shape('a', 'rectangle', 80, 80, 140, 70)]],
  },
  {
    name: 'rounded',
    description: 'A rounded rectangle drawn in one stroke.',
    passes: [[shape('a', 'rounded', 80, 80, 140, 70)]],
  },
  {
    name: 'diamond',
    description: 'A diamond drawn in one stroke.',
    passes: [[shape('a', 'diamond', 80, 80, 130, 90)]],
  },
  {
    name: 'circle',
    description: 'A circle drawn in one stroke.',
    passes: [[shape('a', 'circle', 80, 80, 90, 90)]],
  },
  {
    name: 'ellipse',
    description: 'A wide ellipse, which counts as a circle.',
    passes: [[shape('a', 'circle', 80, 80, 170, 80)]],
  },
  {
    name: 'tall-rectangle',
    description: 'A rectangle taller than it is wide.',
    passes: [[shape('a', 'rectangle', 80, 60, 70, 160)]],
  },
  {
    name: 'small-square',
    description: 'A small square, a little above the minimum size.',
    passes: [[shape('a', 'rectangle', 80, 80, 44, 44, { jitter: 0.6 })]],
  },
  {
    name: 'long-rounded',
    description: 'A long, low rounded rectangle.',
    passes: [[shape('a', 'rounded', 60, 80, 220, 60)]],
  },

  // --- One shape, drawn the way people actually draw ---
  {
    name: 'rectangle-two-strokes',
    description: 'A rectangle drawn as two halves.',
    passes: [[shape('a', 'rectangle', 80, 80, 140, 80, { strokes: 2 })]],
  },
  {
    name: 'rectangle-four-strokes',
    description: 'A rectangle drawn one side at a time.',
    passes: [[shape('a', 'rectangle', 80, 80, 150, 80, { strokes: 4 })]],
  },
  {
    name: 'diamond-two-strokes',
    description: 'A diamond drawn as two halves.',
    passes: [[shape('a', 'diamond', 80, 80, 130, 100, { strokes: 2 })]],
  },
  {
    name: 'diamond-four-strokes',
    description: 'A diamond drawn one side at a time.',
    passes: [[shape('a', 'diamond', 80, 80, 140, 100, { strokes: 4 })]],
  },
  {
    name: 'rounded-two-strokes',
    description: 'A rounded rectangle drawn as two halves.',
    passes: [[shape('a', 'rounded', 80, 80, 150, 80, { strokes: 2 })]],
  },
  {
    name: 'circle-two-strokes',
    description: 'A circle drawn as two arcs.',
    passes: [[shape('a', 'circle', 80, 80, 100, 100, { strokes: 2 })]],
  },
  {
    name: 'rectangle-gap',
    description: 'A rectangle whose outline stops a little short of closing.',
    passes: [[shape('a', 'rectangle', 80, 80, 140, 80, { gap: 12 })]],
  },
  {
    name: 'rectangle-overshoot',
    description: 'A rectangle whose outline runs on past its start.',
    passes: [[shape('a', 'rectangle', 80, 80, 140, 80, { gap: -14 })]],
  },
  {
    name: 'circle-gap',
    description: 'A circle that is not quite closed.',
    passes: [[shape('a', 'circle', 80, 80, 100, 100, { gap: 14 })]],
  },
  {
    name: 'rectangle-tilted',
    description: 'A rectangle drawn a few degrees off level.',
    passes: [[shape('a', 'rectangle', 80, 80, 150, 80, { tilt: 5 })]],
  },
  {
    name: 'ellipse-tilted',
    description: 'An ellipse drawn a few degrees off level.',
    passes: [[shape('a', 'circle', 80, 80, 160, 90, { tilt: -7 })]],
  },
  {
    name: 'rectangle-wobbly',
    description: 'A rectangle drawn with an unsteady hand.',
    passes: [[shape('a', 'rectangle', 80, 80, 160, 100, { jitter: 2 })]],
  },
  {
    name: 'diamond-from-side',
    description: 'A diamond begun at its right-hand point.',
    passes: [[shape('a', 'diamond', 80, 80, 120, 120, { start: 1 })]],
  },

  // --- Two nodes and one connection ---
  {
    name: 'arrow-down',
    description: 'Two rectangles joined by an arrow drawn in one stroke, top to bottom.',
    passes: [
      [
        shape('a', 'rectangle', 100, 40, 140, 70),
        shape('b', 'rectangle', 100, 230, 140, 70),
        link('a', 'b'),
      ],
    ],
  },
  {
    name: 'arrow-across',
    description: 'Two rectangles joined by an arrow, left to right.',
    passes: [
      [
        shape('a', 'rectangle', 40, 100, 130, 70),
        shape('b', 'rectangle', 320, 100, 130, 70),
        link('a', 'b'),
      ],
    ],
  },
  {
    name: 'arrow-separate-head',
    description: 'An arrow whose head is a separate V-shaped stroke.',
    passes: [
      [
        shape('a', 'rectangle', 100, 40, 140, 70),
        shape('b', 'circle', 120, 240, 100, 100),
        link('a', 'b', 'directed', { hand: { head: 'separate' } }),
      ],
    ],
  },
  {
    name: 'arrow-two-barbs',
    description: 'An arrow whose head is two separate short strokes.',
    passes: [
      [
        shape('a', 'rounded', 40, 100, 140, 70),
        shape('b', 'rounded', 330, 100, 140, 70),
        link('a', 'b', 'directed', { hand: { head: 'separate-two' } }),
      ],
    ],
  },
  {
    name: 'plain-line',
    description: 'Two nodes joined by a line with no arrowhead.',
    passes: [
      [
        shape('a', 'circle', 60, 60, 90, 90),
        shape('b', 'circle', 300, 60, 90, 90),
        link('a', 'b', 'undirected'),
      ],
    ],
  },
  {
    name: 'two-way-arrow',
    description: 'An arrow with a head at both ends, drawn in one stroke.',
    passes: [
      [
        shape('a', 'rectangle', 100, 40, 140, 70),
        shape('b', 'rectangle', 100, 250, 140, 70),
        link('a', 'b', 'bidirectional'),
      ],
    ],
  },
  {
    name: 'two-way-separate-heads',
    description: 'A line with a separate head at each end.',
    passes: [
      [
        shape('a', 'rectangle', 40, 100, 130, 70),
        shape('b', 'diamond', 330, 85, 130, 100),
        link('a', 'b', 'bidirectional', { hand: { head: 'separate' } }),
      ],
    ],
  },
  {
    name: 'arrow-drawn-backwards',
    description: 'An arrow drawn starting from its head, so it points at the node it began on.',
    passes: [
      [
        shape('a', 'rectangle', 100, 40, 140, 70),
        shape('b', 'rectangle', 100, 240, 140, 70),
        link('a', 'b', 'directed', { drawnBackwards: true }),
      ],
    ],
  },
  {
    name: 'curved-arrow',
    description: 'An arrow that bows to one side.',
    passes: [
      [
        shape('a', 'rectangle', 40, 60, 130, 70),
        shape('b', 'rectangle', 340, 200, 130, 70),
        link('a', 'b', 'directed', { hand: { curve: 30 } }),
      ],
    ],
  },
  {
    name: 'line-stops-short',
    description: 'A line whose ends stop a little before the nodes.',
    passes: [
      [
        shape('a', 'rectangle', 40, 100, 130, 80),
        shape('b', 'rectangle', 330, 100, 130, 80),
        link('a', 'b', 'undirected', { pad: 9 }),
      ],
    ],
  },
  {
    name: 'arrow-overshoots',
    description: 'An arrow that starts and ends a little inside the nodes.',
    passes: [
      [
        shape('a', 'rectangle', 100, 40, 150, 80),
        shape('b', 'rectangle', 100, 260, 150, 80),
        link('a', 'b', 'directed', { pad: -8 }),
      ],
    ],
  },

  // --- Larger diagrams ---
  {
    name: 'chain-of-three',
    description: 'A rectangle, a diamond and a circle joined in a row by arrows.',
    passes: [
      [
        shape('a', 'rectangle', 110, 30, 140, 70),
        shape('b', 'diamond', 110, 180, 140, 100),
        shape('c', 'circle', 135, 360, 90, 90),
        link('a', 'b'),
        link('b', 'c'),
      ],
    ],
  },
  {
    name: 'decision',
    description: 'A diamond with an arrow to each of two rectangles.',
    passes: [
      [
        shape('q', 'diamond', 200, 40, 150, 100),
        shape('yes', 'rectangle', 60, 260, 140, 70),
        shape('no', 'rectangle', 350, 260, 140, 70),
        link('q', 'yes'),
        link('q', 'no'),
      ],
    ],
  },
  {
    name: 'there-and-back',
    description: 'Two nodes with an arrow each way.',
    passes: [
      [
        shape('a', 'rectangle', 40, 100, 130, 110),
        shape('b', 'rectangle', 340, 100, 130, 110),
        link('a', 'b', 'directed', {
          ends: [
            { x: 173, y: 125 },
            { x: 337, y: 125 },
          ],
        }),
        link('b', 'a', 'directed', {
          ends: [
            { x: 337, y: 185 },
            { x: 173, y: 185 },
          ],
        }),
      ],
    ],
  },
  {
    name: 'two-lines-same-nodes',
    description: 'Two plain lines between the same two nodes; each is its own link.',
    passes: [
      [
        shape('a', 'rectangle', 100, 40, 150, 70),
        shape('b', 'rectangle', 100, 260, 150, 70),
        link('a', 'b', 'undirected', {
          ends: [
            { x: 145, y: 113 },
            { x: 145, y: 257 },
          ],
        }),
        link('a', 'b', 'undirected', {
          ends: [
            { x: 205, y: 113 },
            { x: 205, y: 257 },
          ],
        }),
      ],
    ],
  },
  {
    name: 'flowchart',
    description: 'Five nodes of mixed shapes with five connections.',
    passes: [
      [
        shape('start', 'rounded', 190, 20, 140, 60),
        shape('input', 'rectangle', 190, 140, 140, 70),
        shape('check', 'diamond', 185, 270, 150, 110),
        shape('done', 'circle', 215, 450, 90, 90),
        shape('fix', 'rectangle', 430, 290, 130, 70),
        link('start', 'input'),
        link('input', 'check'),
        link('check', 'done'),
        link('check', 'fix'),
        link('fix', 'input', 'directed', { hand: { curve: 12 } }),
      ],
    ],
  },
  {
    name: 'pipeline',
    description: 'Four rounded nodes in a row, joined left to right.',
    passes: [
      [
        shape('a', 'rounded', 20, 100, 120, 60),
        shape('b', 'rounded', 220, 100, 120, 60),
        shape('c', 'rounded', 420, 100, 120, 60),
        shape('d', 'rounded', 620, 100, 120, 60),
        link('a', 'b'),
        link('b', 'c'),
        link('c', 'd'),
      ],
    ],
  },
  {
    name: 'hub',
    description: 'A circle in the middle with a plain line to each of four rectangles.',
    passes: [
      [
        shape('hub', 'circle', 250, 220, 100, 100),
        shape('n', 'rectangle', 240, 30, 120, 60),
        shape('e', 'rectangle', 480, 240, 120, 60),
        shape('s', 'rectangle', 240, 450, 120, 60),
        shape('w', 'rectangle', 20, 240, 120, 60),
        link('hub', 'n', 'undirected'),
        link('hub', 'e', 'undirected'),
        link('hub', 's', 'undirected'),
        link('hub', 'w', 'undirected'),
      ],
    ],
  },
  {
    name: 'unsteady-diagram',
    description: 'Three nodes and two arrows drawn with an unsteady hand, some in several strokes.',
    hand: { jitter: 1.6 },
    passes: [
      [
        shape('a', 'rectangle', 60, 40, 160, 90, { jitter: 1.6, strokes: 2 }),
        shape('b', 'circle', 380, 40, 110, 110),
        shape('c', 'diamond', 200, 280, 170, 120, { jitter: 1.6, strokes: 4 }),
        link('a', 'c', 'directed', { hand: { head: 'separate' } }),
        link('b', 'c', 'directed'),
      ],
    ],
  },

  // --- Drawn across several pauses ---
  {
    name: 'nodes-then-arrow',
    description: 'Two nodes are drawn and converted; the arrow between them is drawn afterwards.',
    passes: [
      [shape('a', 'rectangle', 100, 40, 140, 70), shape('b', 'rectangle', 100, 240, 140, 70)],
      [link('a', 'b')],
    ],
  },
  {
    name: 'three-sides-then-fourth',
    description: 'Three sides of a rectangle, a pause, then the fourth side.',
    passes: [
      [
        ink((rng) => [
          trace(rng, [
            { x: 80, y: 80 },
            { x: 220, y: 80 },
            { x: 220, y: 160 },
            { x: 80, y: 160 },
          ]),
        ]),
      ],
      [
        {
          ...shape('a', 'rectangle', 80, 80, 140, 80),
          draw: (rng) => [
            trace(rng, [
              { x: 80, y: 160 },
              { x: 80, y: 80 },
            ]),
          ],
        },
      ],
    ],
  },
  {
    name: 'line-then-its-node',
    description: 'A line with a loose end; the node at that end is drawn after a pause.',
    passes: [
      [
        shape('a', 'rectangle', 100, 40, 140, 70),
        link('a', 'b', 'undirected', {
          ends: [
            { x: 170, y: 113 },
            { x: 170, y: 237 },
          ],
        }),
      ],
      [shape('b', 'rectangle', 100, 240, 140, 70)],
    ],
  },
  {
    name: 'late-arrowhead',
    description: 'An arrowhead added after its line was converted makes that link an arrow.',
    passes: [
      [
        shape('a', 'rectangle', 100, 40, 140, 70),
        shape('b', 'rectangle', 100, 240, 140, 70),
        link('a', 'b', 'undirected'),
      ],
      [
        // Drawn by rule, so that the strokes of this scene are the ones recorded for 001.
        head('a', 'b', 'b', {
          draw: (rng) => [
            trace(rng, [
              { x: 162, y: 224 },
              { x: 170, y: 237 },
              { x: 178, y: 224 },
            ]),
          ],
        }),
      ],
    ],
  },
  {
    name: 'second-diagram-later',
    description: 'A second pair of nodes and their arrow are added after the first were converted.',
    passes: [
      [
        shape('a', 'rectangle', 40, 40, 130, 70),
        shape('b', 'circle', 60, 230, 90, 90),
        link('a', 'b'),
      ],
      [
        shape('c', 'diamond', 320, 30, 140, 100),
        shape('d', 'rounded', 320, 240, 140, 70),
        link('c', 'd'),
        link('a', 'c'),
      ],
    ],
  },

  // --- Things that must not be converted ---
  {
    name: 'loose-line',
    description: 'A line with only one end on a node stays a sketch.',
    passes: [
      [
        shape('a', 'rectangle', 100, 40, 140, 70),
        ink((rng) => sketchLine(rng, { x: 170, y: 113 }, { x: 190, y: 260 })),
      ],
    ],
  },
  {
    name: 'line-to-itself',
    description: 'A line from a node back to the same node stays a sketch.',
    passes: [
      [
        shape('a', 'rectangle', 100, 100, 180, 100),
        ink((rng) => [
          trace(rng, [
            { x: 277, y: 120 },
            { x: 340, y: 120 },
            { x: 340, y: 180 },
            { x: 283, y: 180 },
          ]),
        ]),
      ],
    ],
  },
  {
    name: 'scribble',
    description: 'A zigzag is neither a shape nor a connection.',
    passes: [[ink((rng) => sketchScribble(rng, { x: 200, y: 150 }, 160))]],
  },
  {
    name: 'open-shape',
    description: 'Three sides of a box, with the fourth missing, is not a shape.',
    passes: [
      [
        ink((rng) => [
          trace(rng, [
            { x: 80, y: 80 },
            { x: 220, y: 80 },
            { x: 220, y: 170 },
            { x: 80, y: 170 },
          ]),
        ]),
      ],
    ],
  },
  {
    name: 'triangle',
    description: 'A triangle is not one of the four shapes.',
    passes: [
      [
        ink((rng) =>
          closedLoop(rng, [
            [200, 60],
            [300, 220],
            [100, 220],
          ]),
        ),
      ],
    ],
  },
  {
    name: 'tiny-loop',
    description: 'A closed loop smaller than the minimum size.',
    passes: [
      [
        ink((rng) =>
          closedLoop(rng, [
            [100, 100],
            [118, 100],
            [118, 116],
            [100, 116],
          ]),
        ),
      ],
    ],
  },
  {
    name: 'box-around-boxes',
    description: 'A big box drawn around two nodes is a grouping, not a node.',
    passes: [
      [
        shape('a', 'rectangle', 80, 90, 120, 70),
        shape('b', 'rectangle', 280, 90, 120, 70),
        ink((rng) =>
          closedLoop(rng, [
            [40, 50],
            [440, 50],
            [440, 200],
            [40, 200],
          ]),
        ),
      ],
    ],
  },
  {
    name: 'node-and-scribble',
    description: 'A node with a scribble beside it: only the node converts.',
    passes: [
      [
        shape('a', 'circle', 60, 60, 100, 100),
        ink((rng) => sketchScribble(rng, { x: 320, y: 110 }, 140)),
      ],
    ],
  },
  {
    name: 'star',
    description: 'A five-pointed star is not one of the four shapes.',
    passes: [
      [
        ink((rng) =>
          closedLoop(
            rng,
            Array.from({ length: 10 }, (_, i): [number, number] => {
              const radius = i % 2 === 0 ? 70 : 28;
              const angle = -Math.PI / 2 + (Math.PI * i) / 5;
              return [200 + radius * Math.cos(angle), 160 + radius * Math.sin(angle)];
            }),
          ),
        ),
      ],
    ],
  },

  // --- Feature 002: an arrowhead drawn on a line that was already converted ---
  {
    name: 'late-arrowhead-near-end',
    group: 'late-arrowhead',
    description: 'A late arrowhead at the end where the line was started turns the link round.',
    passes: [
      [
        shape('a', 'rectangle', 100, 40, 140, 70),
        shape('b', 'rounded', 100, 250, 140, 70),
        link('a', 'b', 'undirected'),
      ],
      [head('a', 'b', 'a')],
    ],
  },
  {
    name: 'late-arrowhead-other-end',
    group: 'late-arrowhead',
    description: 'A late arrowhead at the tail of an arrow makes it a two-way arrow.',
    passes: [
      [
        shape('a', 'rectangle', 60, 80, 130, 70),
        shape('b', 'diamond', 340, 70, 130, 90),
        link('a', 'b'),
      ],
      [head('a', 'b', 'a')],
    ],
  },
  {
    name: 'late-arrowhead-both-ends',
    group: 'late-arrowhead',
    description: 'Arrowheads added at both ends of a converted line in one pause: two-way.',
    passes: [
      [
        shape('a', 'circle', 80, 40, 100, 100),
        shape('b', 'rectangle', 60, 280, 140, 70),
        link('a', 'b', 'undirected'),
      ],
      [head('a', 'b', 'b'), head('a', 'b', 'a')],
    ],
  },
  {
    name: 'late-arrowhead-second-barb',
    group: 'late-arrowhead',
    description: 'An arrow drawn with one barb gets its second barb later: still one arrow.',
    passes: [
      [
        shape('a', 'rectangle', 60, 80, 130, 70),
        shape('b', 'rectangle', 340, 80, 130, 70),
        link('a', 'b', 'undirected'),
        head('a', 'b', 'b', { hand: { drawn: 'first-barb' } }),
      ],
      [head('a', 'b', 'b', { hand: { drawn: 'second-barb' } })],
    ],
  },
  {
    name: 'late-arrowhead-two-barbs',
    group: 'late-arrowhead',
    description: 'A late arrowhead drawn as two separate barbs.',
    passes: [
      [
        shape('a', 'rounded', 80, 40, 150, 70),
        shape('b', 'rounded', 80, 260, 150, 70),
        link('a', 'b', 'undirected'),
      ],
      [head('a', 'b', 'b', { hand: { drawn: 'two' } })],
    ],
  },
  {
    name: 'late-arrowhead-with-new-node',
    group: 'late-arrowhead',
    description: 'In one pause: an arrowhead for an old line, a new node, and an arrow to it.',
    passes: [
      [
        shape('a', 'rectangle', 60, 60, 130, 70),
        shape('b', 'rectangle', 60, 260, 130, 70),
        link('a', 'b', 'undirected'),
      ],
      [head('a', 'b', 'b'), shape('c', 'diamond', 330, 250, 130, 90), link('b', 'c')],
    ],
  },
  {
    name: 'late-arrowhead-in-flowchart',
    group: 'late-arrowhead',
    description: 'Three nodes joined by plain lines; arrowheads are added to both lines later.',
    passes: [
      [
        shape('a', 'rounded', 180, 30, 140, 60),
        shape('b', 'diamond', 185, 170, 130, 90),
        shape('c', 'rectangle', 180, 350, 140, 70),
      ],
      [link('a', 'b', 'undirected'), link('b', 'c', 'undirected')],
      [head('b', 'c', 'c'), head('a', 'b', 'b')],
    ],
  },
  {
    name: 'late-arrowhead-too-far',
    group: 'late-arrowhead',
    description: 'A small V drawn well away from the end of a line is not its arrowhead.',
    passes: [
      [
        shape('a', 'rectangle', 60, 80, 130, 70),
        shape('b', 'rectangle', 360, 80, 130, 70),
        link('a', 'b', 'undirected'),
      ],
      [head('a', 'b', 'b', { shift: { x: -70, y: 45 }, expected: false })],
    ],
  },

  // --- Feature 002, User Story 2: the hexagon, and polygons that are no node shape ---
  {
    name: 'hexagon',
    group: 'polygon',
    description: 'A hexagon with points to the left and right, as Mermaid draws it.',
    passes: [[shape('a', 'hexagon', 80, 80, 150, 76)]],
  },
  {
    name: 'hexagon-point-up',
    group: 'polygon',
    description: 'A regular hexagon with a point at the top.',
    passes: [
      [
        {
          ...shape('a', 'hexagon', 80, 60, 120, 120),
          draw: (rng) =>
            sketchHexagon(rng, { x: 80, y: 60, width: 120, height: 120 }, { pointUp: true }),
        },
      ],
    ],
  },
  {
    name: 'hexagon-three-strokes',
    group: 'polygon',
    description: 'A hexagon drawn in three strokes.',
    passes: [[shape('a', 'hexagon', 80, 80, 160, 80, { strokes: 3 })]],
  },
  {
    name: 'hexagon-with-arrow',
    group: 'polygon',
    description: 'A hexagon with an arrow to a rectangle.',
    passes: [
      [
        shape('a', 'hexagon', 60, 80, 150, 76),
        shape('b', 'rectangle', 340, 82, 130, 70),
        link('a', 'b'),
      ],
    ],
  },
  {
    name: 'pentagon',
    group: 'polygon',
    description: 'A pentagon is no node shape and stays a sketch; it is not a circle.',
    passes: [[ink((rng) => sketchPolygon(rng, regular(5, 160, 160, 60)))]],
  },
  {
    name: 'heptagon',
    group: 'polygon',
    description: 'A heptagon is no node shape and stays a sketch; it is not a circle.',
    passes: [[ink((rng) => sketchPolygon(rng, regular(7, 160, 160, 62)))]],
  },
  {
    name: 'octagon',
    group: 'polygon',
    description: 'An octagon is no node shape and stays a sketch; it is not a circle.',
    passes: [[ink((rng) => sketchPolygon(rng, regular(8, 160, 160, 64)))]],
  },
  {
    name: 'l-shape',
    group: 'polygon',
    description: 'An L has six corners, but it is no hexagon: it stays a sketch.',
    passes: [
      [
        ink((rng) =>
          closedLoop(rng, [
            [80, 80],
            [140, 80],
            [140, 150],
            [210, 150],
            [210, 210],
            [80, 210],
          ]),
        ),
      ],
    ],
  },

  // --- Feature 002, User Story 3: strokes drawn over an outline again ---
  {
    name: 'overdrawn-side',
    group: 'overdrawn',
    description: 'A rectangle drawn with one stroke per side, and one side gone over again.',
    passes: [[shape('a', 'rectangle', 80, 80, 150, 80, { strokes: 4, retrace: 1 })]],
  },
  {
    name: 'overdrawn-pair-first',
    group: 'overdrawn',
    description: 'A side is drawn twice before the other three sides of the rectangle.',
    passes: [
      [
        {
          ...shape('a', 'rectangle', 80, 80, 150, 80),
          draw: (rng) => {
            const [top, right, bottom, left, again] = sketchRectangle(
              rng,
              { x: 80, y: 80, width: 150, height: 80 },
              { strokes: 4, retrace: 0 },
            );
            return [top!, again!, right!, bottom!, left!];
          },
        },
      ],
    ],
  },
  {
    name: 'overdrawn-across-pause',
    group: 'overdrawn',
    description: 'A side is drawn twice, the pen rests, and then the other three sides follow.',
    passes: [
      [ink(ACROSS_PAUSE.pair)],
      [{ ...shape('a', 'rectangle', 90, 80, 150, 80), draw: ACROSS_PAUSE.rest }],
    ],
  },
  {
    name: 'overdrawn-diamond',
    group: 'overdrawn',
    description: 'A diamond drawn with one stroke per side, and one side gone over again.',
    passes: [[shape('a', 'diamond', 80, 60, 140, 110, { strokes: 4, retrace: 2 })]],
  },
  {
    name: 'overdrawn-half',
    group: 'overdrawn',
    description: 'A rounded rectangle drawn as two halves, and one half gone over again.',
    passes: [[shape('a', 'rounded', 80, 80, 160, 80, { strokes: 2, retrace: 0 })]],
  },
  {
    name: 'overdrawn-with-arrow',
    group: 'overdrawn',
    description: 'A rectangle with a side gone over again, and an arrow from it to a circle.',
    passes: [
      [
        shape('a', 'rectangle', 60, 80, 140, 80, { strokes: 4, retrace: 3 }),
        shape('b', 'circle', 340, 70, 100, 100),
        link('a', 'b'),
      ],
    ],
  },
  {
    name: 'overdrawn-line-inside',
    group: 'overdrawn',
    description: 'A line across the inside of a rectangle is not part of it and stays a sketch.',
    passes: [
      [
        shape('a', 'rectangle', 80, 80, 160, 100, { strokes: 4 }),
        ink((rng) => sketchLine(rng, { x: 96, y: 128 }, { x: 224, y: 134 })),
      ],
    ],
  },

  // --- Feature 002, User Story 4: long shapes drawn at an angle ---
  // Every long shape here is at least twice as long as wide (spec Assumptions).
  {
    name: 'rotated-rectangle-30',
    group: 'rotation',
    description: 'A long rectangle drawn at 30 degrees becomes an upright rectangle.',
    passes: [[shape('a', 'rectangle', 100, 140, 200, 80, { tilt: 30 })]],
  },
  {
    name: 'rotated-rectangle-45',
    group: 'rotation',
    description: 'A long rectangle drawn at 45 degrees becomes an upright rectangle.',
    passes: [[shape('a', 'rectangle', 100, 150, 210, 70, { tilt: 45 })]],
  },
  {
    name: 'rotated-rectangle-60',
    group: 'rotation',
    description: 'A long rectangle drawn at 60 degrees becomes an upright rectangle.',
    passes: [[shape('a', 'rectangle', 100, 140, 200, 80, { tilt: 60, strokes: 2 })]],
  },
  {
    name: 'rotated-ellipse',
    group: 'rotation',
    description: 'A long ellipse drawn at an angle becomes a circle node.',
    passes: [[shape('a', 'circle', 100, 140, 200, 80, { tilt: 40 })]],
  },
  {
    name: 'rotated-rounded',
    group: 'rotation',
    description: 'A long rounded rectangle drawn at an angle becomes a rounded node.',
    passes: [[shape('a', 'rounded', 100, 140, 200, 80, { tilt: -35 })]],
  },
  {
    name: 'rotated-diamond',
    group: 'rotation',
    description: 'A long diamond drawn at an angle becomes a diamond node.',
    passes: [[shape('a', 'diamond', 100, 140, 210, 90, { tilt: 50 })]],
  },
  {
    name: 'rotated-hexagon',
    group: 'rotation',
    description: 'A long hexagon drawn at an angle becomes a hexagon node.',
    passes: [[shape('a', 'hexagon', 100, 140, 200, 80, { tilt: 35 })]],
  },
  {
    name: 'square-on-corner',
    group: 'rotation',
    description: 'A square turned onto its corner is a diamond, as it always was.',
    passes: [
      [
        {
          ...shape('a', 'diamond', 100, 100, 110, 110),
          draw: (rng) =>
            sketchRectangle(rng, { x: 100, y: 100, width: 110, height: 110 }, { tilt: 45 }),
        },
      ],
    ],
  },
  {
    name: 'rotated-with-line',
    group: 'rotation',
    description: 'A line drawn from the outline of a slanted long rectangle to another node.',
    passes: [
      [
        shape('a', 'rectangle', 60, 120, 200, 80, { tilt: 40 }),
        shape('b', 'circle', 380, 300, 100, 100),
        // From 3 px beyond the far end of the bar as it is drawn, to the circle.
        link('a', 'b', 'directed', {
          ends: [turnedPoint(263, 160, { x: 160, y: 160 }, 40), { x: 381, y: 322 }],
        }),
      ],
    ],
  },
];
