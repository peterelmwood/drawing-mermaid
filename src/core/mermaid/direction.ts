import { center } from '../geometry';
import type { DiagramDocument } from '../model';

export type FlowDirection = 'TD' | 'LR';

/**
 * The flow direction of the diagram: `LR` when connected nodes are further apart
 * horizontally than vertically in total, and `TD` otherwise, including when there are no
 * connections.
 */
export function flowDirection(
  document: Pick<DiagramDocument, 'nodes' | 'connections'>,
): FlowDirection {
  const centers = new Map(document.nodes.map((node) => [node.id, center(node.bounds)]));
  let horizontal = 0;
  let vertical = 0;
  for (const connection of document.connections) {
    const from = centers.get(connection.from);
    const to = centers.get(connection.to);
    if (from === undefined || to === undefined) {
      continue;
    }
    horizontal += Math.abs(to.x - from.x);
    vertical += Math.abs(to.y - from.y);
  }
  return horizontal > vertical ? 'LR' : 'TD';
}
