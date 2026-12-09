import { center, type Bounds, type Vec } from '../geometry';
import type { Connection, DiagramDocument, NodeShape } from '../model';

/**
 * How far the top and bottom corners of the tidy hexagon are set in from the corners of its
 * box: a quarter of the box's height, and no more than a quarter of its width. This is how
 * Mermaid draws its hexagon (specs/002-recognition-gaps/contracts/ui-contract.md).
 */
export function hexagonInset(bounds: Bounds): number {
  return Math.min(bounds.height / 4, bounds.width / 4);
}

/**
 * Whether a point lies inside a node's tidy shape. A rounded rectangle is treated as its box:
 * the difference is a few pixels at the corners.
 */
export function insideShape(shape: NodeShape, bounds: Bounds, point: Vec): boolean {
  const middle = center(bounds);
  const u = Math.abs(point.x - middle.x) / (bounds.width / 2);
  const v = Math.abs(point.y - middle.y) / (bounds.height / 2);
  switch (shape) {
    case 'diamond':
      return u + v <= 1;
    case 'circle':
      return u * u + v * v <= 1;
    case 'hexagon':
      // Full width at mid-height, narrowing by the inset towards the top and the bottom.
      return v <= 1 && u + (hexagonInset(bounds) / (bounds.width / 2)) * v <= 1;
    case 'rectangle':
    case 'rounded':
      return u <= 1 && v <= 1;
  }
}

/** The place on the segment from `inside` to `outside` where it crosses the edge of the shape. */
function crossing(shape: NodeShape, bounds: Bounds, inside: Vec, outside: Vec): Vec {
  let near = inside;
  let far = outside;
  // Halving sixteen times places the crossing to well under a hundredth of a pixel.
  for (let i = 0; i < 16; i++) {
    const half = { x: (near.x + far.x) / 2, y: (near.y + far.y) / 2 };
    if (insideShape(shape, bounds, half)) {
      near = half;
    } else {
      far = half;
    }
  }
  return far;
}

/** The path with whatever lies inside the shape at its start cut off. */
function trimStart(path: readonly Vec[], shape: NodeShape, bounds: Bounds): Vec[] {
  const firstOutside = path.findIndex((point) => !insideShape(shape, bounds, point));
  if (firstOutside <= 0) {
    // Nothing to cut (it starts outside), or nothing would be left (it never leaves).
    return [...path];
  }
  const edge = crossing(shape, bounds, path[firstOutside - 1]!, path[firstOutside]!);
  return [edge, ...path.slice(firstOutside)];
}

/**
 * A connection's line as it is drawn tidily: the part of its path that lies outside the two
 * nodes it joins, so that the line and its arrowheads meet the nodes' edges and are not hidden
 * underneath them. A line that stops short of a node is left as it was drawn.
 */
export function tidyPath(connection: Connection, document: Pick<DiagramDocument, 'nodes'>): Vec[] {
  const from = document.nodes.find((node) => node.id === connection.from);
  const to = document.nodes.find((node) => node.id === connection.to);
  let path = [...connection.path];
  if (from !== undefined) {
    path = trimStart(path, from.shape, from.bounds);
  }
  if (to !== undefined) {
    path = trimStart(path.reverse(), to.shape, to.bounds).reverse();
  }
  return path;
}
