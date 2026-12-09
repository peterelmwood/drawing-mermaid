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
  sketchHead,
  sketchHexagon,
  sketchLine,
  sketchRectangle,
  sketchRounded,
  type ArrowOptions,
  type HandOptions,
  type HeadOptions,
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

/**
 * An arrowhead drawn on its own at one end of a link that is already drawn, usually in a
 * later pass than the link (feature 002, FR-050). It changes the direction the link is
 * expected to have, and leaves the link's line of the text where it is.
 */
export interface HeadItem {
  readonly kind: 'head';
  /** The two nodes of the link, in either order. The latest link between them is meant. */
  readonly from: string;
  readonly to: string;
  /** The node at whose end of the line the arrowhead is drawn. */
  readonly at: string;
  readonly hand?: HeadOptions;
  /** Moves the arrowhead this far away from the end of the line. Default: not at all. */
  readonly shift?: Vec;
  /** Draws the arrowhead's strokes by hand-written rule, in place of the usual V. */
  readonly draw?: (rng: Rng) => RawStroke[];
  /** Set to false when the strokes are not expected to join the link. */
  readonly expected?: boolean;
}

/** Strokes that are not expected to convert into anything. */
export interface InkItem {
  readonly kind: 'ink';
  readonly draw: (rng: Rng) => RawStroke[];
}

export type SceneItem = NodeItem | LinkItem | HeadItem | InkItem;

/** The behavior of feature 002 that a scene was written to judge (spec SC-010). */
export type SceneGroup = 'late-arrowhead' | 'polygon' | 'overdrawn' | 'rotation';

export interface Scene {
  readonly name: string;
  readonly description: string;
  /** Set on the scenes of feature 002 only; the accuracy gate counts them group by group. */
  readonly group?: SceneGroup;
  /** What is drawn before each pause, in drawing order. */
  readonly passes: readonly (readonly SceneItem[])[];
  /** Overrides the hand options of every item that has none of its own. */
  readonly hand?: HandOptions;
}

export interface BuiltScene {
  readonly name: string;
  readonly description: string;
  readonly group?: SceneGroup;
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
  // The slanted sides of the tidy hexagon take this share of the half width.
  const inset = Math.min(box.height / 4, box.width / 4) / (box.width / 2);
  // The share of the way to the target at which the shape's own equation equals 1.
  const scale =
    shape === 'diamond'
      ? 1 / (u + v)
      : shape === 'circle'
        ? 1 / Math.hypot(u, v)
        : shape === 'hexagon'
          ? 1 / Math.max(v, u + inset * v)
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
    case 'hexagon':
      return sketchHexagon(rng, item.box, hand);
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

/** A link of a scene as it is expected to come out, which later arrowheads can change. */
interface ExpectedLink {
  from: string;
  to: string;
  /** Whether there is an arrowhead at the `from` end and at the `to` end. */
  headAtFrom: boolean;
  headAtTo: boolean;
  /** Arrowheads drawn in the pass that is being drawn, which count together at its end. */
  lateAtFrom: boolean;
  lateAtTo: boolean;
  /** Where the line was drawn: the place of its `from` end and of its `to` end. */
  ends: readonly [Vec, Vec];
  readonly expected: boolean;
  readonly pass: number;
  readonly order: number;
}

function directionOf(link: ExpectedLink): ConnectionDirection {
  if (link.headAtFrom && link.headAtTo) {
    return 'bidirectional';
  }
  return link.headAtFrom || link.headAtTo ? 'directed' : 'undirected';
}

/** Draws a late arrowhead and records what it does to the link it is drawn on. */
function drawHead(rng: Rng, item: HeadItem, links: readonly ExpectedLink[]): RawStroke[] {
  const link = links.findLast(
    (candidate) =>
      (candidate.from === item.from && candidate.to === item.to) ||
      (candidate.from === item.to && candidate.to === item.from),
  );
  if (link === undefined || (item.at !== link.from && item.at !== link.to)) {
    throw new Error(`arrowhead at ${item.at}: there is no link ${item.from} - ${item.to} yet`);
  }
  const atFrom = item.at === link.from;
  const [start, end] = link.ends;
  const shift = item.shift ?? { x: 0, y: 0 };
  const tip = atFrom ? start : end;
  const towards = atFrom ? end : start;
  const strokes =
    item.draw !== undefined
      ? item.draw(rng)
      : sketchHead(
          rng,
          { x: tip.x + shift.x, y: tip.y + shift.y },
          { x: towards.x + shift.x, y: towards.y + shift.y },
          item.hand,
        );
  if (item.expected !== false) {
    link.lateAtFrom ||= atFrom;
    link.lateAtTo ||= !atFrom;
  }
  return strokes;
}

/** At a pause, the arrowheads drawn since the last one join their links, all at once. */
function settleHeads(links: readonly ExpectedLink[]): void {
  for (const link of links) {
    link.headAtFrom ||= link.lateAtFrom;
    link.headAtTo ||= link.lateAtTo;
    link.lateAtFrom = false;
    link.lateAtTo = false;
    // A line whose only arrowhead is where it starts points at that node (001 FR-012).
    if (link.headAtFrom && !link.headAtTo) {
      [link.from, link.to] = [link.to, link.from];
      link.ends = [link.ends[1], link.ends[0]];
      link.headAtFrom = false;
      link.headAtTo = true;
    }
  }
}

const BRACKETS: Record<NodeShape, [string, string]> = {
  rectangle: ['[', ']'],
  rounded: ['(', ')'],
  diamond: ['{', '}'],
  circle: ['((', '))'],
  hexagon: ['{{', '}}'],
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
  const links: ExpectedLink[] = [];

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
      if (item.kind === 'head') {
        strokes.push(...drawHead(rng, { ...item, hand: { ...scene.hand, ...item.hand } }, links));
        continue;
      }
      strokes.push(...drawLink(rng, item, nodes, hand));
      links.push({
        from: item.from,
        to: item.to,
        headAtFrom: item.direction === 'bidirectional',
        headAtTo: item.direction !== 'undirected',
        lateAtFrom: false,
        lateAtTo: false,
        ends: linkEnds(item, nodes),
        expected: item.expected !== false,
        pass,
        order: links.length,
      });
    }
    settleHeads(links);
    return strokes;
  });
  const expectedLinks = links.filter((link) => link.expected);

  // A line converts in the pass in which the later of its two nodes exists, and connections
  // are numbered in the order they convert.
  const convertsIn = ({ from, to, pass }: ExpectedLink): number =>
    Math.max(pass, drawnInPass.get(from) ?? Infinity, drawnInPass.get(to) ?? Infinity);
  expectedLinks.sort((a, b) => convertsIn(a) - convertsIn(b) || a.order - b.order);

  let across = 0;
  let down = 0;
  const linkLines = expectedLinks.map((link) => {
    const from = numbers.get(link.from);
    const to = numbers.get(link.to);
    if (from === undefined || to === undefined) {
      throw new Error(`link ${link.from} -> ${link.to} is expected but one of its nodes is not`);
    }
    const a = middle(nodes.get(link.from)!.box);
    const b = middle(nodes.get(link.to)!.box);
    across += Math.abs(b.x - a.x);
    down += Math.abs(b.y - a.y);
    return `    n${String(from)} ${ARROWS[directionOf(link)]} n${String(to)}`;
  });

  const expected =
    nodeLines.length === 0
      ? null
      : [`flowchart ${across > down ? 'LR' : 'TD'}`, ...nodeLines, ...linkLines].join('\n');
  return {
    name: scene.name,
    description: scene.description,
    ...(scene.group === undefined ? {} : { group: scene.group }),
    passes,
    expected,
  };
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

/** Shorthand for an arrowhead drawn on the link between two nodes, at the end at `at`. */
export function head(
  from: string,
  to: string,
  at: string,
  options: Partial<Omit<HeadItem, 'kind' | 'from' | 'to' | 'at'>> = {},
): HeadItem {
  return { kind: 'head', from, to, at, ...options };
}

/** Shorthand for strokes that should stay a sketch. */
export function ink(draw: (rng: Rng) => RawStroke[]): InkItem {
  return { kind: 'ink', draw };
}
