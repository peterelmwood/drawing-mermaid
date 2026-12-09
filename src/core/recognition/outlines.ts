import { distance, pathLength, type Vec } from '../geometry';
import type { Stroke } from '../model';
import {
  JOIN_TOLERANCE_PX,
  JOIN_TOLERANCE_RATIO,
  MAX_CHAIN_STEPS,
  MAX_OUTLINE_STROKES,
} from './thresholds';

/** A closed path made of one or more strokes. */
export interface Outline {
  /** The strokes it is made of, in the order they were drawn. */
  readonly strokes: readonly Stroke[];
  /** The points of those strokes joined end to end, going once around. */
  readonly points: readonly Vec[];
}

/** One stroke of a chain, and whether it is followed backwards. */
interface Link {
  readonly index: number;
  readonly reversed: boolean;
}

interface OpenStroke {
  readonly stroke: Stroke;
  readonly first: Vec;
  readonly last: Vec;
  readonly length: number;
}

/** How close two stroke ends must be to count as joined, given the lengths of their strokes. */
export function joinTolerance(lengthA: number, lengthB: number): number {
  return Math.max(JOIN_TOLERANCE_PX, JOIN_TOLERANCE_RATIO * Math.max(lengthA, lengthB));
}

/** A closed chain, and the points of its strokes joined end to end. */
interface Chain {
  readonly links: readonly Link[];
  readonly points: readonly Vec[];
}

/** Says whether the points of a closed chain, going once around, are a shape. */
export type ShapeTest = (points: readonly Vec[]) => boolean;

const endOf = (open: OpenStroke, link: Link): Vec => (link.reversed ? open.first : open.last);

/** One stroke of a chain: its points, and whether the chain follows it from its end. */
export interface ChainPart {
  readonly points: readonly Vec[];
  readonly reversed: boolean;
}

/** The joined points of a chain that was joined before, with what it was joined from. */
interface Joined {
  readonly parts: readonly ChainPart[];
  readonly points: readonly Vec[];
}

/** The chains joined so far, by the point array of the stroke each begins with. */
const joinedBefore = new WeakMap<readonly Vec[], Joined[]>();

/**
 * The points of a chain's strokes joined end to end; the chain has at least one stroke. The
 * same strokes followed the same way give the same array every time (002 research R13): what
 * is worked out for an outline is remembered against its array, so a chain that is found again
 * in a later pass, or refused again, costs nothing more. Strokes are told apart by their point
 * arrays, which are never changed after they are drawn.
 */
export function joinParts(parts: readonly ChainPart[]): readonly Vec[] {
  const head = parts[0]!.points;
  let known = joinedBefore.get(head);
  if (known === undefined) {
    known = [];
    joinedBefore.set(head, known);
  }
  const same = known.find(
    (joined) =>
      joined.parts.length === parts.length &&
      joined.parts.every(
        (part, index) =>
          part.points === parts[index]!.points && part.reversed === parts[index]!.reversed,
      ),
  );
  if (same !== undefined) {
    return same.points;
  }
  const points = parts.flatMap((part) =>
    part.reversed ? [...part.points].reverse() : part.points,
  );
  known.push({ parts, points });
  // No more are kept than one search from this stroke can close.
  if (known.length > MAX_CHAIN_STEPS) {
    known.shift();
  }
  return points;
}

/**
 * Finds outlines among open strokes by following ends that meet (research R3). Strokes are
 * given in drawing order. Starting from each stroke not yet used, later strokes are joined on,
 * nearest end first, until the path returns to where it began. A path that never returns is
 * given up, and its strokes stay available.
 *
 * With `isShape`, a path that returns to where it began is kept only when its points pass
 * that test; otherwise the search goes on with the next join, as if the path had not returned
 * (002 research R13). Two strokes drawn over each other return to where they began and are no
 * shape: they must not keep each other from the outline that one of them belongs to.
 */
export function chainOutlines(
  strokes: readonly Stroke[],
  isShape: ShapeTest = () => true,
): Outline[] {
  const open: OpenStroke[] = strokes.map((stroke) => ({
    stroke,
    first: stroke.points[0]!,
    last: stroke.points[stroke.points.length - 1]!,
    length: pathLength(stroke.points),
  }));
  const used = new Set<number>();
  const outlines: Outline[] = [];

  for (let start = 0; start < open.length; start++) {
    if (used.has(start)) {
      continue;
    }
    const chain = findChain(open, used, start, isShape);
    if (chain === null) {
      continue;
    }
    for (const link of chain.links) {
      used.add(link.index);
    }
    outlines.push({
      strokes: chain.links
        .map((link) => link.index)
        .sort((a, b) => a - b)
        .map((index) => open[index]!.stroke),
      points: chain.points,
    });
  }
  return outlines;
}

/**
 * A closed chain that begins with the stroke at `start`, uses only later strokes and passes
 * the test for a shape, or `null`.
 */
function findChain(
  open: readonly OpenStroke[],
  used: ReadonlySet<number>,
  start: number,
  isShape: ShapeTest,
): Chain | null {
  const head = open[start]!;
  const chain: Link[] = [{ index: start, reversed: false }];
  const inChain = new Set([start]);
  let steps = 0;
  let points: readonly Vec[] = [];

  const extend = (): boolean => {
    const tailLink = chain[chain.length - 1]!;
    const tail = open[tailLink.index]!;
    const tailEnd = endOf(tail, tailLink);
    if (
      chain.length >= 2 &&
      distance(tailEnd, head.first) <= joinTolerance(tail.length, head.length)
    ) {
      // Back where it began. A chain that is no shape ends here all the same: the search
      // goes back and tries the next join.
      points = joinParts(
        chain.map((link) => ({
          points: open[link.index]!.stroke.points,
          reversed: link.reversed,
        })),
      );
      return isShape(points);
    }
    if (chain.length >= MAX_OUTLINE_STROKES) {
      return false;
    }
    const candidates: { link: Link; gap: number }[] = [];
    for (let index = start + 1; index < open.length; index++) {
      if (used.has(index) || inChain.has(index)) {
        continue;
      }
      const candidate = open[index]!;
      const tolerance = joinTolerance(tail.length, candidate.length);
      // The candidate followed as drawn, and then backwards.
      const gap = distance(tailEnd, candidate.first);
      if (gap <= tolerance) {
        candidates.push({ link: { index, reversed: false }, gap });
      }
      const reversedGap = distance(tailEnd, candidate.last);
      if (reversedGap <= tolerance) {
        candidates.push({ link: { index, reversed: true }, gap: reversedGap });
      }
    }
    // Nearest first; the sort is stable, so equal gaps keep drawing order.
    candidates.sort((a, b) => a.gap - b.gap);
    for (const { link } of candidates) {
      if (steps >= MAX_CHAIN_STEPS) {
        return false;
      }
      steps++;
      chain.push(link);
      inChain.add(link.index);
      if (extend()) {
        return true;
      }
      chain.pop();
      inChain.delete(link.index);
    }
    return false;
  };

  return extend() ? { links: chain, points } : null;
}
