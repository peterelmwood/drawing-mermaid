import { describe, expect, it } from 'vitest';
import { buildScene, head, link, shape, type Scene, type SceneItem } from '../../support/scene';
import { createRng, sketchHead, trace } from '../../support/sketch';

// Two boxes one above the other. A link from `a` to `b` runs down from (160, 113) to
// (160, 237): 3 px clear of each box.
const a = shape('a', 'rectangle', 100, 40, 120, 70);
const b = shape('b', 'rectangle', 100, 240, 120, 70);
const c = shape('c', 'rectangle', 400, 240, 120, 70);
const STILL = { jitter: 0 };

function scene(...passes: SceneItem[][]): Scene {
  return { name: 'test', description: 'A scene for a test.', passes, hand: STILL };
}

/** The lines of the expected text after the header and the nodes. */
function links(built: { expected: string | null }): string[] {
  return built
    .expected!.split('\n')
    .slice(1)
    .filter((line) => !line.includes('"'));
}

describe('sketchHead', () => {
  const tip = { x: 160, y: 237 };
  const towards = { x: 160, y: 113 };
  const ends = (stroke: readonly { x: number; y: number }[]): number[] => {
    const first = stroke[0]!;
    const last = stroke[stroke.length - 1]!;
    return [first.x, first.y, last.x, last.y].map((value) => Math.round(value * 10) / 10);
  };

  it('draws one V through the tip, with barbs of 16 px that open back along the line', () => {
    const [v, ...others] = sketchHead(createRng(1), tip, towards, STILL);
    expect(others).toEqual([]);
    // 16 px at 28 degrees either side of straight up: 7.5 across, 14.1 up.
    expect(ends(v!)).toEqual([167.5, 222.9, 152.5, 222.9]);
    expect(v!.some((point) => point.x === 160 && point.y === 237)).toBe(true);
  });

  it('draws two barbs from the tip, or either one alone', () => {
    const two = sketchHead(createRng(1), tip, towards, { ...STILL, drawn: 'two' });
    expect(two.map(ends)).toEqual([
      [160, 237, 167.5, 222.9],
      [160, 237, 152.5, 222.9],
    ]);
    const first = sketchHead(createRng(1), tip, towards, { ...STILL, drawn: 'first-barb' });
    const second = sketchHead(createRng(1), tip, towards, { ...STILL, drawn: 'second-barb' });
    expect(first.map(ends)).toEqual([[160, 237, 167.5, 222.9]]);
    expect(second.map(ends)).toEqual([[160, 237, 152.5, 222.9]]);
  });

  it('draws barbs of the size asked for', () => {
    const [v] = sketchHead(createRng(1), tip, towards, { ...STILL, headSize: 32 });
    expect(ends(v!)).toEqual([175, 208.7, 145, 208.7]);
  });

  it('draws the same strokes for the same seed, and wobbles unless told not to', () => {
    expect(sketchHead(createRng(5), tip, towards)).toEqual(sketchHead(createRng(5), tip, towards));
    expect(sketchHead(createRng(5), tip, towards)).not.toEqual(
      sketchHead(createRng(6), tip, towards),
    );
  });
});

describe('a late arrowhead in a scene', () => {
  it('is drawn in its own pass, at the end of the line it names', () => {
    const built = buildScene(scene([a, b, link('a', 'b', 'undirected')], [head('a', 'b', 'b')]), 1);
    expect(built.passes.map((pass) => pass.length)).toEqual([3, 1]);
    const [v] = built.passes[1]!;
    expect(v!.some((point) => point.x === 160 && point.y === 237)).toBe(true);
    expect(v![0]!.y).toBeCloseTo(222.9, 1);
  });

  it('is drawn at the other end when it names the other node', () => {
    const built = buildScene(scene([a, b, link('a', 'b', 'undirected')], [head('a', 'b', 'a')]), 1);
    const [v] = built.passes[1]!;
    expect(v!.some((point) => point.x === 160 && point.y === 113)).toBe(true);
    expect(v![0]!.y).toBeCloseTo(127.1, 1);
  });

  it.each<[string, SceneItem[], SceneItem[], string]>([
    [
      'a plain line and its far end',
      [link('a', 'b', 'undirected')],
      [head('a', 'b', 'b')],
      'n1 --> n2',
    ],
    [
      'a plain line and its near end',
      [link('a', 'b', 'undirected')],
      [head('a', 'b', 'a')],
      'n2 --> n1',
    ],
    [
      'a plain line and both ends',
      [link('a', 'b', 'undirected')],
      [head('a', 'b', 'a'), head('a', 'b', 'b')],
      'n1 <--> n2',
    ],
    [
      'a plain line and both ends, far end first',
      [link('a', 'b', 'undirected')],
      [head('a', 'b', 'b'), head('a', 'b', 'a')],
      'n1 <--> n2',
    ],
    ['an arrow and its tail', [link('a', 'b')], [head('a', 'b', 'a')], 'n1 <--> n2'],
    ['an arrow and its head again', [link('a', 'b')], [head('a', 'b', 'b')], 'n1 --> n2'],
    ['a two-way arrow', [link('a', 'b', 'bidirectional')], [head('a', 'b', 'a')], 'n1 <--> n2'],
    [
      'a link named the other way round',
      [link('a', 'b', 'undirected')],
      [head('b', 'a', 'b')],
      'n1 --> n2',
    ],
  ])('expects, for %s, the link that results', (_name, first, second, expected) => {
    const built = buildScene(scene([a, b, ...first], second), 1);
    expect(links(built)).toEqual([`    ${expected}`]);
  });

  it('turns the link round first when the two ends get their arrowheads in two pauses', () => {
    const link1 = link('a', 'b', 'undirected');
    const together = buildScene(
      scene([a, b, link1], [head('a', 'b', 'a'), head('a', 'b', 'b')]),
      1,
    );
    const apart = buildScene(scene([a, b, link1], [head('a', 'b', 'a')], [head('a', 'b', 'b')]), 1);
    expect(links(together)).toEqual(['    n1 <--> n2']);
    // After the first pause the link runs from b to a, and a two-way arrow keeps its ends.
    expect(links(apart)).toEqual(['    n2 <--> n1']);
  });

  it('leaves the link on its line of the text', () => {
    const built = buildScene(
      scene(
        [a, b, c, link('a', 'b', 'undirected'), link('b', 'c', 'undirected')],
        [link('a', 'c'), head('a', 'b', 'a')],
      ),
      1,
    );
    expect(links(built)).toEqual(['    n2 --> n1', '    n2 --- n3', '    n1 --> n3']);
  });

  it('counts as drawn with the line when it is in the same pass', () => {
    const built = buildScene(
      scene([a, b, link('a', 'b', 'undirected'), head('a', 'b', 'b', { hand: { drawn: 'two' } })]),
      1,
    );
    expect(built.passes.map((pass) => pass.length)).toEqual([5]);
    expect(links(built)).toEqual(['    n1 --> n2']);
  });

  it('changes nothing when it is not expected to join the link', () => {
    const built = buildScene(
      scene(
        [a, b, link('a', 'b', 'undirected')],
        [head('a', 'b', 'b', { shift: { x: 60, y: 0 }, expected: false })],
      ),
      1,
    );
    expect(links(built)).toEqual(['    n1 --- n2']);
    // Moved 60 px to the right of the end of the line.
    expect(built.passes[1]![0]!.some((point) => point.x === 220 && point.y === 237)).toBe(true);
  });

  it('is drawn by its own rule when it has one, and still changes the link', () => {
    const drawnBy = (rng: () => number) => [
      trace(
        rng,
        [
          { x: 150, y: 225 },
          { x: 160, y: 237 },
        ],
        STILL,
      ),
    ];
    const built = buildScene(
      scene([a, b, link('a', 'b', 'undirected')], [head('a', 'b', 'b', { draw: drawnBy })]),
      1,
    );
    expect(built.passes[1]).toHaveLength(1);
    expect(built.passes[1]![0]![0]).toMatchObject({ x: 150, y: 225 });
    expect(links(built)).toEqual(['    n1 --> n2']);
  });

  it('refuses an arrowhead for a link that is not drawn, or at a node the link does not join', () => {
    expect(() => buildScene(scene([a, b], [head('a', 'b', 'b')]), 1)).toThrow(
      'arrowhead at b: there is no link a - b yet',
    );
    expect(() =>
      buildScene(scene([a, b, c, link('a', 'b', 'undirected')], [head('a', 'b', 'c')]), 1),
    ).toThrow('arrowhead at c: there is no link a - b yet');
  });

  it('draws the same strokes for the same seed', () => {
    const wobbly: Scene = {
      name: 'test',
      description: 'A scene for a test.',
      passes: [[a, b, link('a', 'b', 'undirected')], [head('a', 'b', 'b')]],
    };
    expect(buildScene(wobbly, 4)).toEqual(buildScene(wobbly, 4));
    expect(buildScene(wobbly, 4).passes[1]).not.toEqual(buildScene(wobbly, 5).passes[1]);
  });
});

describe('a scene with a group', () => {
  it('carries its group, and a scene without one has none', () => {
    const plain = scene([a]);
    expect(buildScene({ ...plain, group: 'late-arrowhead' }, 1).group).toBe('late-arrowhead');
    expect('group' in buildScene(plain, 1)).toBe(false);
  });

  it('writes a hexagon in double braces', () => {
    const built = buildScene(scene([shape('h', 'hexagon', 100, 100, 140, 70), b]), 1);
    expect(built.expected).toBe('flowchart TD\n    n1{{"Node 1"}}\n    n2["Node 2"]');
  });
});
