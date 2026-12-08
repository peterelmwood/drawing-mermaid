import { describe, expect, it } from 'vitest';
import type { Vec } from '../../../src/core/geometry';
import { box } from '../../support/builders';
import { buildScene, edgePoint, ink, link, shape, type Scene } from '../../support/scene';
import {
  createRng,
  sketchArrow,
  sketchDiamond,
  sketchEllipse,
  sketchLine,
  sketchRectangle,
  sketchRounded,
  sketchScribble,
  trace,
  type RawStroke,
  type Rng,
} from '../../support/sketch';

const frame = box(80, 80, 140, 70);
const from: Vec = { x: 100, y: 100 };
const to: Vec = { x: 300, y: 160 };

/** Every drawing function of the simulator, each with fixed arguments. */
const drawings: readonly (readonly [string, (rng: Rng) => RawStroke[]])[] = [
  ['trace', (rng) => [trace(rng, [from, to, { x: 300, y: 260 }])]],
  ['sketchRectangle', (rng) => sketchRectangle(rng, frame)],
  ['sketchRounded', (rng) => sketchRounded(rng, frame, 17)],
  ['sketchDiamond', (rng) => sketchDiamond(rng, frame)],
  ['sketchEllipse', (rng) => sketchEllipse(rng, frame)],
  ['sketchLine', (rng) => sketchLine(rng, from, to)],
  ['sketchLine, curved', (rng) => sketchLine(rng, from, to, { curve: 20 })],
  ['sketchArrow', (rng) => sketchArrow(rng, from, to)],
  ['sketchArrow, separate heads', (rng) => sketchArrow(rng, from, to, { head: 'separate-two' })],
  ['sketchScribble', (rng) => sketchScribble(rng, from, 120)],
];

describe('createRng', () => {
  it('gives the same numbers for the same seed', () => {
    const first = createRng(42);
    const second = createRng(42);
    const numbers = Array.from({ length: 20 }, () => first());
    expect(Array.from({ length: 20 }, () => second())).toEqual(numbers);
  });

  it('gives different numbers for different seeds', () => {
    const first = createRng(1);
    const second = createRng(2);
    const numbers = Array.from({ length: 20 }, () => first());
    expect(Array.from({ length: 20 }, () => second())).not.toEqual(numbers);
  });

  it('gives numbers from 0 up to but not including 1, and not all the same', () => {
    const rng = createRng(7);
    const numbers = Array.from({ length: 500 }, () => rng());
    expect(numbers.every((n) => n >= 0 && n < 1)).toBe(true);
    expect(new Set(numbers).size).toBeGreaterThan(490);
  });
});

describe.each(drawings)('%s', (_name, draw) => {
  it('draws the same strokes for the same seed', () => {
    expect(draw(createRng(5))).toEqual(draw(createRng(5)));
  });

  it('draws different strokes for different seeds', () => {
    expect(draw(createRng(5))).not.toEqual(draw(createRng(6)));
  });

  it('records at least two points per stroke, with times that start at 0 and never go back', () => {
    const strokes = draw(createRng(5));
    expect(strokes.length).toBeGreaterThanOrEqual(1);
    for (const points of strokes) {
      expect(points.length).toBeGreaterThanOrEqual(2);
      expect(points[0]!.t).toBe(0);
      for (let i = 1; i < points.length; i++) {
        expect(points[i]!.t).toBeGreaterThanOrEqual(points[i - 1]!.t);
      }
      expect(points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    }
  });
});

describe('the number of strokes', () => {
  it('is one for a closed outline unless asked otherwise', () => {
    expect(sketchRectangle(createRng(1), frame)).toHaveLength(1);
    expect(sketchRounded(createRng(1), frame, 17)).toHaveLength(1);
    expect(sketchDiamond(createRng(1), frame)).toHaveLength(1);
    expect(sketchEllipse(createRng(1), frame)).toHaveLength(1);
  });

  it('is four with `strokes: 4`', () => {
    expect(sketchRectangle(createRng(1), frame, { strokes: 4 })).toHaveLength(4);
    expect(sketchRounded(createRng(1), frame, 17, { strokes: 4 })).toHaveLength(4);
    expect(sketchDiamond(createRng(1), frame, { strokes: 4 })).toHaveLength(4);
    expect(sketchEllipse(createRng(1), frame, { strokes: 4 })).toHaveLength(4);
  });

  it('gives each side of a square its own stroke, end to end', () => {
    const strokes = sketchRectangle(createRng(1), box(80, 80, 100, 100), { strokes: 4, jitter: 0 });
    const ends = strokes.map((points) => [points[0]!, points[points.length - 1]!]);
    expect(ends.map(([first, last]) => [first!.x, first!.y, last!.x, last!.y])).toEqual([
      [80, 80, 180, 80],
      [180, 80, 180, 180],
      [180, 180, 80, 180],
      [80, 180, 80, 80],
    ]);
  });

  it('cuts the outline of an oblong into strokes of equal length', () => {
    // 140 x 70: a perimeter of 420, so each of four strokes is 105 long.
    const strokes = sketchRectangle(createRng(1), frame, { strokes: 4, jitter: 0 });
    const ends = strokes.map((points) => [points[0]!, points[points.length - 1]!]);
    expect(ends.map(([first, last]) => [first!.x, first!.y, last!.x, last!.y])).toEqual([
      [80, 80, 185, 80],
      [185, 80, 220, 150],
      [220, 150, 115, 150],
      [115, 150, 80, 80],
    ]);
  });

  it('is one for a line and for an arrow drawn without lifting', () => {
    expect(sketchLine(createRng(1), from, to)).toHaveLength(1);
    expect(sketchArrow(createRng(1), from, to)).toHaveLength(1);
    expect(sketchArrow(createRng(1), from, to, { bothEnds: true })).toHaveLength(1);
    expect(sketchScribble(createRng(1), from, 100)).toHaveLength(1);
  });

  it('counts the separate strokes of an arrowhead', () => {
    expect(sketchArrow(createRng(1), from, to, { head: 'separate' })).toHaveLength(2);
    expect(sketchArrow(createRng(1), from, to, { head: 'separate-two' })).toHaveLength(3);
    expect(sketchArrow(createRng(1), from, to, { head: 'separate', bothEnds: true })).toHaveLength(
      3,
    );
    expect(
      sketchArrow(createRng(1), from, to, { head: 'separate-two', bothEnds: true }),
    ).toHaveLength(5);
  });
});

describe('a hand without wobble', () => {
  it('draws a line from its start to its end', () => {
    const [line] = sketchLine(createRng(1), from, to, { jitter: 0 });
    expect([line![0]!.x, line![0]!.y]).toEqual([100, 100]);
    expect([line![line!.length - 1]!.x, line![line!.length - 1]!.y]).toEqual([300, 160]);
  });

  it('closes an outline exactly, stops short with a positive gap, and overshoots with a negative one', () => {
    const closing = (gap: number): number => {
      const [points] = sketchRectangle(createRng(1), frame, { jitter: 0, gap });
      const first = points![0]!;
      const last = points![points!.length - 1]!;
      return Math.hypot(last.x - first.x, last.y - first.y);
    };
    expect(closing(0)).toBe(0);
    expect(closing(10)).toBeCloseTo(10, 9);
    expect(closing(-10)).toBeCloseTo(10, 9);
  });
});

describe('edgePoint', () => {
  // An 80 x 60 box around (40, 30), and a target along the 3:4:5 direction (0.8, 0.6) from
  // its middle. That direction passes through the corner of the box.
  const frame = box(0, 0, 80, 60);
  const target: Vec = { x: 120, y: 90 };
  const close = (actual: Vec, x: number, y: number): void => {
    expect(actual.x).toBeCloseTo(x, 9);
    expect(actual.y).toBeCloseTo(y, 9);
  };

  it('is on the edge of a rectangle with no pad, outside with a positive one, inside with a negative one', () => {
    close(edgePoint('rectangle', frame, target, 0), 80, 60);
    close(edgePoint('rectangle', frame, target, 10), 88, 66);
    close(edgePoint('rectangle', frame, target, -10), 72, 54);
  });

  it('treats a rounded rectangle like a rectangle', () => {
    close(edgePoint('rounded', frame, target, 0), 80, 60);
    close(edgePoint('rounded', frame, target, 10), 88, 66);
    close(edgePoint('rounded', frame, target, -10), 72, 54);
  });

  it('is on the edge of a diamond, halfway to the corner of its box', () => {
    close(edgePoint('diamond', frame, target, 0), 60, 45);
    close(edgePoint('diamond', frame, target, 10), 68, 51);
    close(edgePoint('diamond', frame, target, -10), 52, 39);
  });

  it('is on the edge of an ellipse', () => {
    // The ellipse meets that direction at 1 / sqrt(2) of the way to the corner.
    const reach = 50 / Math.SQRT2;
    close(edgePoint('circle', frame, target, 0), 40 + 0.8 * reach, 30 + 0.6 * reach);
    close(edgePoint('circle', frame, target, 10), 40 + 0.8 * (reach + 10), 30 + 0.6 * (reach + 10));
    close(
      edgePoint('circle', frame, target, -10),
      40 + 0.8 * (reach - 10),
      30 + 0.6 * (reach - 10),
    );
  });

  it('works towards a target straight to the left or straight above', () => {
    close(edgePoint('rectangle', frame, { x: -500, y: 30 }, 5), -5, 30);
    close(edgePoint('diamond', frame, { x: -500, y: 30 }, -5), 5, 30);
    close(edgePoint('circle', frame, { x: 40, y: -500 }, 5), 40, -5);
    close(edgePoint('rounded', frame, { x: 40, y: -500 }, -5), 40, 5);
  });
});

describe('buildScene', () => {
  const scene: Scene = {
    name: 'small',
    description: 'A rectangle and a circle joined by an arrow, with a scribble beside them.',
    passes: [
      [
        shape('a', 'rectangle', 60, 100, 140, 70),
        shape('b', 'circle', 320, 90, 90, 90),
        link('a', 'b', 'directed'),
        ink((rng) => sketchScribble(rng, { x: 200, y: 400 }, 100)),
      ],
    ],
  };

  it('gives the text the person drawing would expect', () => {
    expect(buildScene(scene, 1).expected).toBe(
      ['flowchart LR', '    n1["Node 1"]', '    n2(("Node 2"))', '    n1 --> n2'].join('\n'),
    );
  });

  it('keeps the name and description, and draws one stroke per item here', () => {
    const built = buildScene(scene, 1);
    expect(built.name).toBe('small');
    expect(built.description).toBe(scene.description);
    expect(built.passes).toHaveLength(1);
    expect(built.passes[0]).toHaveLength(4);
  });

  it('draws the same strokes for the same seed and different ones for another', () => {
    expect(buildScene(scene, 1)).toEqual(buildScene(scene, 1));
    expect(buildScene(scene, 1).passes).not.toEqual(buildScene(scene, 2).passes);
    expect(buildScene(scene, 2).expected).toBe(buildScene(scene, 1).expected);
  });

  it('writes every shape and direction in Mermaid, top-down when the links run downwards', () => {
    const tall: Scene = {
      name: 'tall',
      description: 'One of each shape in a column, joined by each kind of link.',
      passes: [
        [shape('a', 'rectangle', 100, 40, 120, 60), shape('b', 'rounded', 100, 180, 120, 60)],
        [
          shape('c', 'diamond', 100, 320, 120, 80),
          shape('d', 'circle', 110, 480, 100, 100),
          link('a', 'b', 'undirected'),
          link('b', 'c', 'bidirectional'),
          link('c', 'd', 'directed'),
        ],
      ],
    };
    const built = buildScene(tall, 3);
    expect(built.passes.map((pass) => pass.length)).toEqual([2, 5]);
    expect(built.expected).toBe(
      [
        'flowchart TD',
        '    n1["Node 1"]',
        '    n2("Node 2")',
        '    n3{"Node 3"}',
        '    n4(("Node 4"))',
        '    n1 --- n2',
        '    n2 <--> n3',
        '    n3 --> n4',
      ].join('\n'),
    );
  });

  it('expects nothing when no shape is drawn', () => {
    const empty: Scene = {
      name: 'ink-only',
      description: 'Only a scribble.',
      passes: [[ink((rng) => sketchScribble(rng, { x: 200, y: 200 }, 100))]],
    };
    expect(buildScene(empty, 1).expected).toBeNull();
  });
});
