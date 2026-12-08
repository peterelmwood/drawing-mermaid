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

const endOf = (open: OpenStroke, link: Link): Vec => (link.reversed ? open.first : open.last);

/**
 * Finds outlines among open strokes by following ends that meet (research R3). Strokes are
 * given in drawing order. Starting from each stroke not yet used, later strokes are joined on,
 * nearest end first, until the path returns to where it began. A path that never returns is
 * given up, and its strokes stay available.
 */
export function chainOutlines(strokes: readonly Stroke[]): Outline[] {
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
    const chain = findChain(open, used, start);
    if (chain === null) {
      continue;
    }
    for (const link of chain) {
      used.add(link.index);
    }
    outlines.push({
      strokes: chain
        .map((link) => link.index)
        .sort((a, b) => a - b)
        .map((index) => open[index]!.stroke),
      points: chain.flatMap((link) => {
        const points = open[link.index]!.stroke.points;
        return link.reversed ? [...points].reverse() : points;
      }),
    });
  }
  return outlines;
}

/** A closed chain that begins with the stroke at `start` and uses only later strokes, or `null`. */
function findChain(
  open: readonly OpenStroke[],
  used: ReadonlySet<number>,
  start: number,
): Link[] | null {
  const head = open[start]!;
  const chain: Link[] = [{ index: start, reversed: false }];
  const inChain = new Set([start]);
  let steps = 0;

  const extend = (): boolean => {
    const tailLink = chain[chain.length - 1]!;
    const tail = open[tailLink.index]!;
    const tailEnd = endOf(tail, tailLink);
    if (
      chain.length >= 2 &&
      distance(tailEnd, head.first) <= joinTolerance(tail.length, head.length)
    ) {
      return true;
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

  return extend() ? chain : null;
}
