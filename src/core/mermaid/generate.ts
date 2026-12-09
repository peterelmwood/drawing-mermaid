import {
  placeholderName,
  type Connection,
  type ConnectionDirection,
  type DiagramDocument,
  type DiagramNode,
  type NodeShape,
} from '../model';
import { flowDirection } from './direction';
import { escapeLabel } from './escape';

const INDENT = '    ';

/** What surrounds a node's quoted label, by shape. */
const BRACKETS: Record<NodeShape, readonly [open: string, close: string]> = {
  rectangle: ['[', ']'],
  rounded: ['(', ')'],
  diamond: ['{', '}'],
  circle: ['((', '))'],
  hexagon: ['{{', '}}'],
};

const LINKS: Record<ConnectionDirection, string> = {
  directed: '-->',
  bidirectional: '<-->',
  undirected: '---',
};

function nodeLine(node: DiagramNode): string {
  const [open, close] = BRACKETS[node.shape];
  const label = escapeLabel(node.label ?? placeholderName(node.id));
  return `${node.id}${open}"${label}"${close}`;
}

function connectionLine(connection: Connection): string {
  const link = LINKS[connection.direction];
  const label = connection.label === null ? '' : `|"${escapeLabel(connection.label)}"|`;
  return `${connection.from} ${link}${label} ${connection.to}`;
}

/**
 * The Mermaid flowchart text for a document, exactly as fixed by
 * specs/001-sketch-to-mermaid/contracts/mermaid-output.md and, for the hexagon, by
 * specs/002-recognition-gaps/contracts/mermaid-output.md; or `null` when there are no nodes.
 */
export function generateMermaid(
  document: Pick<DiagramDocument, 'nodes' | 'connections'>,
): string | null {
  if (document.nodes.length === 0) {
    return null;
  }
  const body = [...document.nodes.map(nodeLine), ...document.connections.map(connectionLine)];
  return [`flowchart ${flowDirection(document)}`, ...body.map((line) => INDENT + line)].join('\n');
}
