// Describes a diagram the way a person means it ("a rectangle here, an arrow from it to that
// diamond") and turns it into simulated hand-drawn strokes, together with the Mermaid text
// that person would expect. The expected text is built here from the description alone, never
// from what the recognizer says, so it can be used to judge the recognizer.

import type { Bounds, Vec } from '../../src/core/geometry';
import type { ConnectionDirection, NodeShape } from '../../src/core/model';
import {
  createRng,
  sketchArrow,
  sketchDiamond,
  sketchEllipse,
  sketchLine,
  sketchRectangle,
  sketchRounded,
  type ArrowOptions,
  type HandOptions,
  type RawStroke,
  type Rng,
} from './sketch';

/** A shape the person means to be a node. */
export interface NodeItem {
  readonly kind: 'node';
  /** A name used by links in the same scene. */
  readonly key: string;
  readonly shape: NodeShape;
  readonly box: Bounds;
  readonly hand?: HandOptions;
  /** Draws the node's strokes by hand-written rule, in place of the usual outline. */
  readonly draw?: (rng: Rng) => RawStroke[];
  /** Set to false when the drawing is deliberately too poor to be recognized. */
  readonly expected?: boolean;
}

/** A line the person means to be a connection. */
export interface LinkItem {
  readonly kind: 'link';
  readonly from: string;
  readonly to: string;
  readonly direction: ConnectionDirection;
  readonly hand?: ArrowOptions;
  /** Pixels between each end of the line and the node's edge: positive stops short, negative overshoots. Default 3. */
  readonly pad?: number;
  /**
   * Where the line starts and ends, in place of the edges of the two nodes. With this, a link
   * may name a node that is only drawn in a later pass; it then converts in that pass.
   */
  readonly ends?: readonly [Vec, Vec];
  /** Draw the stroke from the `to` end to the `from` end. Default false. */
  readonly drawnBackwards?: boolean;
  /** Set to false when the line is not expected to convert. */
  readonly expected?: boolean;
}

/** Strokes that are not expected to convert into anything. */
export interface InkItem {
  readonly kind: 'ink';
  readonly draw: (rng: Rng) => RawStroke[];
}

export type SceneItem = NodeItem | LinkItem | InkItem;

export interface Scene {
  readonly name: string;
  readonly description: string;
  /** What is drawn before each pause, in drawing order. */
  readonly passes: readonly (readonly SceneItem[])[];
  /** Overrides the hand options of every item that has none of its own. */
  readonly hand?: HandOptions;
}

export interface BuiltScene {
  readonly name: string;
  readonly description: string;
  /** The strokes drawn before each pause. */
  readonly passes: RawStroke[][];
  /** The Mermaid text the person expects once every pause has passed, or `null` for none. */
  readonly expected: string | null;
}

const middle = (box: Bounds): Vec => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

/**
 * Where the straight line from the middle of `box` towards `target` crosses the edge of the
 * shape, moved `pad` pixels further along (outwards when positive).
 */
export function edgePoint(shape: NodeShape, box: Bounds, target: Vec, pad: number): Vec {
  const from = middle(box);
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const u = Math.abs(dx) / (box.width / 2);
  const v = Math.abs(dy) / (box.height / 2);
  // The share of the way to the target at which the shape's own equation equals 1.
  const scale =
    shape === 'diamond'
      ? 1 / (u + v)
      : shape === 'circle'
        ? 1 / Math.hypot(u, v)
        : 1 / Math.max(u, v);
  const reach = scale * length + pad;
  return { x: from.x + (dx / length) * reach, y: from.y + (dy / length) * reach };
}

function reversed(stroke: RawStroke): RawStroke {
  const last = stroke[stroke.length - 1]!.t;
  return [...stroke].reverse().map((point) => ({ x: point.x, y: point.y, t: last - point.t }));
}

function drawNode(rng: Rng, item: NodeItem, hand: HandOptions): RawStroke[] {
  if (item.draw !== undefined) {
    return item.draw(rng);
  }
  switch (item.shape) {
    case 'rectangle':
      return sketchRectangle(rng, item.box, hand);
    case 'rounded':
      return sketchRounded(rng, item.box, Math.min(item.box.width, item.box.height) / 4, hand);
    case 'diamond':
      return sketchDiamond(rng, item.box, hand);
    case 'circle':
      return sketchEllipse(rng, item.box, hand);
  }
}

function linkEnds(item: LinkItem, nodes: ReadonlyMap<string, NodeItem>): readonly [Vec, Vec] {
  if (item.ends !== undefined) {
    return item.ends;
  }
  const from = nodes.get(item.from);
  const to = nodes.get(item.to);
  if (from === undefined || to === undefined) {
    throw new Error(`link ${item.from} -> ${item.to} names a node that is not drawn yet`);
  }
  const pad = item.pad ?? 3;
  return [
    edgePoint(from.shape, from.box, middle(to.box), pad),
    edgePoint(to.shape, to.box, middle(from.box), pad),
  ];
}

function drawLink(
  rng: Rng,
  item: LinkItem,
  nodes: ReadonlyMap<string, NodeItem>,
  hand: ArrowOptions,
): RawStroke[] {
  const [start, end] = linkEnds(item, nodes);
  const strokes =
    item.direction === 'undirected'
      ? sketchLine(rng, start, end, hand)
      : sketchArrow(rng, start, end, { ...hand, bothEnds: item.direction === 'bidirectional' });
  // Only the line itself is drawn the other way round; separate heads stay as they are.
  return item.drawnBackwards === true ? [reversed(strokes[0]!), ...strokes.slice(1)] : strokes;
}

const BRACKETS: Record<NodeShape, [string, string]> = {
  rectangle: ['[', ']'],
  rounded: ['(', ')'],
  diamond: ['{', '}'],
  circle: ['((', '))'],
};
const ARROWS: Record<ConnectionDirection, string> = {
  directed: '-->',
  bidirectional: '<-->',
  undirected: '---',
};

/** Draws a scene with a seeded hand and works out the Mermaid text it should become. */
export function buildScene(scene: Scene, seed: number): BuiltScene {
  const rng = createRng(seed);
  const nodes = new Map<string, NodeItem>();
  const numbers = new Map<string, number>();
  const drawnInPass = new Map<string, number>();
  const nodeLines: string[] = [];
  const links: { item: LinkItem; pass: number; order: number }[] = [];

  const passes = scene.passes.map((items, pass) => {
    const strokes: RawStroke[] = [];
    for (const item of items) {
      if (item.kind === 'ink') {
        strokes.push(...item.draw(rng));
        continue;
      }
      const hand = { ...scene.hand, ...item.hand };
      if (item.kind === 'node') {
        nodes.set(item.key, item);
        drawnInPass.set(item.key, pass);
        strokes.push(...drawNode(rng, item, hand));
        if (item.expected !== false) {
          const number = numbers.size + 1;
          numbers.set(item.key, number);
          const [open, close] = BRACKETS[item.shape];
          nodeLines.push(`    n${String(number)}${open}"Node ${String(number)}"${close}`);
        }
        continue;
      }
      strokes.push(...drawLink(rng, item, nodes, hand));
      if (item.expected !== false) {
        links.push({ item, pass, order: links.length });
      }
    }
    return strokes;
  });

  // A line converts in the pass in which the later of its two nodes exists, and connections
  // are numbered in the order they convert.
  const convertsIn = ({ item, pass }: (typeof links)[number]): number =>
    Math.max(pass, drawnInPass.get(item.from) ?? Infinity, drawnInPass.get(item.to) ?? Infinity);
  links.sort((a, b) => convertsIn(a) - convertsIn(b) || a.order - b.order);

  let across = 0;
  let down = 0;
  const linkLines = links.map(({ item }) => {
    const from = numbers.get(item.from);
    const to = numbers.get(item.to);
    if (from === undefined || to === undefined) {
      throw new Error(`link ${item.from} -> ${item.to} is expected but one of its nodes is not`);
    }
    const a = middle(nodes.get(item.from)!.box);
    const b = middle(nodes.get(item.to)!.box);
    across += Math.abs(b.x - a.x);
    down += Math.abs(b.y - a.y);
    return `    n${String(from)} ${ARROWS[item.direction]} n${String(to)}`;
  });

  const expected =
    nodeLines.length === 0
      ? null
      : [`flowchart ${across > down ? 'LR' : 'TD'}`, ...nodeLines, ...linkLines].join('\n');
  return { name: scene.name, description: scene.description, passes, expected };
}

/** Shorthand for a node item. */
export function shape(
  key: string,
  kind: NodeShape,
  x: number,
  y: number,
  width: number,
  height: number,
  hand?: HandOptions,
): NodeItem {
  return {
    kind: 'node',
    key,
    shape: kind,
    box: { x, y, width, height },
    ...(hand ? { hand } : {}),
  };
}

/** Shorthand for a link item. */
export function link(
  from: string,
  to: string,
  direction: ConnectionDirection = 'directed',
  options: Partial<Omit<LinkItem, 'kind' | 'from' | 'to' | 'direction'>> = {},
): LinkItem {
  return { kind: 'link', from, to, direction, ...options };
}

/** Shorthand for strokes that should stay a sketch. */
export function ink(draw: (rng: Rng) => RawStroke[]): InkItem {
  return { kind: 'ink', draw };
}
