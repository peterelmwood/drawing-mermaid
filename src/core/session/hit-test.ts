import { contains, distanceToPath, type Vec } from '../geometry';
import type { DiagramDocument, ElementRef } from '../model';

/** How near a point must be to a connection's line to count as on it, in pixels. */
export const CONNECTION_HIT_TOLERANCE_PX = 10;

/**
 * The converted element at a point: the most recently created node whose box contains the
 * point; failing that, the nearest connection whose line passes within the tolerance; failing
 * that, `null`. Sketch ink is never hit.
 */
export function hitTest(document: DiagramDocument, point: Vec): ElementRef | null {
  for (let i = document.nodes.length - 1; i >= 0; i--) {
    const node = document.nodes[i]!;
    if (contains(node.bounds, point)) {
      return { kind: 'node', element: node };
    }
  }
  let nearest: ElementRef | null = null;
  let nearestDistance = Infinity;
  for (const connection of document.connections) {
    const distance = distanceToPath(point, connection.path);
    // Strictly nearer, so an earlier connection keeps the hit when a later one is as near.
    if (distance <= CONNECTION_HIT_TOLERANCE_PX && distance < nearestDistance) {
      nearest = { kind: 'connection', element: connection };
      nearestDistance = distance;
    }
  }
  return nearest;
}
