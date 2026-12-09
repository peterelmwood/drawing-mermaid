import { center, type Vec } from '../../core/geometry';
import {
  placeholderName,
  sketchStrokes,
  type Connection,
  type DiagramDocument,
  type DiagramNode,
} from '../../core/model';
import { hexagonInset, tidyPath } from '../../core/session';
import { pathMidpoint } from './layout';

/**
 * The few drawing operations the renderer uses. A real canvas context has all of them; tests
 * pass a context that records the calls.
 */
export type DrawingContext = Pick<
  CanvasRenderingContext2D,
  | 'beginPath'
  | 'clearRect'
  | 'closePath'
  | 'ellipse'
  | 'fill'
  | 'fillRect'
  | 'fillStyle'
  | 'fillText'
  | 'font'
  | 'lineCap'
  | 'lineJoin'
  | 'lineTo'
  | 'lineWidth'
  | 'measureText'
  | 'moveTo'
  | 'quadraticCurveTo'
  | 'rect'
  | 'setTransform'
  | 'stroke'
  | 'strokeStyle'
  | 'textAlign'
  | 'textBaseline'
>;

export interface Size {
  readonly width: number;
  readonly height: number;
}

export const INK_COLOR = '#1c2330';
export const INK_WIDTH = 2.5;
export const ELEMENT_COLOR = '#1f5fbf';
export const ELEMENT_FILL = '#eef4fd';
export const ELEMENT_WIDTH = 2;
export const LABEL_COLOR = '#1c2330';
export const PLACEHOLDER_COLOR = '#6b7686';
export const LABEL_BACKGROUND = '#ffffff';
export const LABEL_FONT = '14px system-ui, sans-serif';
export const LABEL_PADDING = 8;
export const ARROW_LENGTH = 12;
export const ARROW_HALF_WIDTH = 5;

const ELLIPSIS = '…';

/**
 * The text cut short with an ellipsis so that it is no wider than `maxWidth`. Text that fits
 * is returned as it is; when not even one character fits, only the ellipsis is left.
 */
export function fitText(
  context: Pick<DrawingContext, 'measureText'>,
  text: string,
  maxWidth: number,
): string {
  if (context.measureText(text).width <= maxWidth) {
    return text;
  }
  const characters = Array.from(text);
  for (let kept = characters.length - 1; kept > 0; kept--) {
    const candidate = characters.slice(0, kept).join('').trimEnd() + ELLIPSIS;
    if (context.measureText(candidate).width <= maxWidth) {
      return candidate;
    }
  }
  return ELLIPSIS;
}

/** Sets the scale for a display with `pixelRatio` device pixels per CSS pixel. */
export function scaleLayer(context: DrawingContext, pixelRatio: number): void {
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
}

export function clearLayer(context: DrawingContext, size: Size): void {
  context.clearRect(0, 0, size.width, size.height);
}

function useInk(context: DrawingContext): void {
  context.strokeStyle = INK_COLOR;
  context.lineWidth = INK_WIDTH;
  context.lineCap = 'round';
  context.lineJoin = 'round';
}

/**
 * Draws the newest piece of the stroke in progress on the active layer. Only this piece is
 * drawn, so the cost of a pointer move does not grow with the drawing (research R8, PB-1).
 */
export function drawInkSegment(context: DrawingContext, from: Vec, to: Vec): void {
  useInk(context);
  context.beginPath();
  context.moveTo(from.x, from.y);
  context.lineTo(to.x, to.y);
  context.stroke();
}

function tracePath(context: DrawingContext, path: readonly Vec[]): void {
  context.beginPath();
  path.forEach((point, index) => {
    if (index === 0) {
      context.moveTo(point.x, point.y);
    } else {
      context.lineTo(point.x, point.y);
    }
  });
}

function traceNode(context: DrawingContext, node: DiagramNode): void {
  const { x, y, width, height } = node.bounds;
  const middle = center(node.bounds);
  context.beginPath();
  switch (node.shape) {
    case 'rectangle':
      context.rect(x, y, width, height);
      break;
    case 'rounded': {
      const radius = Math.min(width, height) / 4;
      context.moveTo(x + radius, y);
      context.lineTo(x + width - radius, y);
      context.quadraticCurveTo(x + width, y, x + width, y + radius);
      context.lineTo(x + width, y + height - radius);
      context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
      context.lineTo(x + radius, y + height);
      context.quadraticCurveTo(x, y + height, x, y + height - radius);
      context.lineTo(x, y + radius);
      context.quadraticCurveTo(x, y, x + radius, y);
      context.closePath();
      break;
    }
    case 'diamond':
      context.moveTo(middle.x, y);
      context.lineTo(x + width, middle.y);
      context.lineTo(middle.x, y + height);
      context.lineTo(x, middle.y);
      context.closePath();
      break;
    case 'circle':
      context.ellipse(middle.x, middle.y, width / 2, height / 2, 0, 0, 2 * Math.PI);
      break;
    case 'hexagon': {
      const inset = hexagonInset(node.bounds);
      context.moveTo(x + inset, y);
      context.lineTo(x + width - inset, y);
      context.lineTo(x + width, middle.y);
      context.lineTo(x + width - inset, y + height);
      context.lineTo(x + inset, y + height);
      context.lineTo(x, middle.y);
      context.closePath();
      break;
    }
  }
}

/** How much of a node's width its label may use, by shape. */
function labelRoom(node: DiagramNode): number {
  const { width } = node.bounds;
  switch (node.shape) {
    case 'diamond':
      return width / 2;
    case 'circle':
      return width * 0.75;
    case 'hexagon':
      // The width between the slanted sides.
      return width - 2 * hexagonInset(node.bounds);
    case 'rectangle':
    case 'rounded':
      return width - 2 * LABEL_PADDING;
  }
}

function drawNode(context: DrawingContext, node: DiagramNode): void {
  traceNode(context, node);
  context.fillStyle = ELEMENT_FILL;
  context.fill();
  context.strokeStyle = ELEMENT_COLOR;
  context.lineWidth = ELEMENT_WIDTH;
  context.stroke();

  const middle = center(node.bounds);
  // A node without a label shows its placeholder name, the same one the Mermaid text uses.
  context.fillStyle = node.label === null ? PLACEHOLDER_COLOR : LABEL_COLOR;
  const text = fitText(context, node.label ?? placeholderName(node.id), labelRoom(node));
  context.fillText(text, middle.x, middle.y);
}

/** Draws a filled arrowhead with its point at `tip`, pointing away from `from`. */
function drawArrowhead(context: DrawingContext, from: Vec, tip: Vec): void {
  const length = Math.hypot(tip.x - from.x, tip.y - from.y);
  if (length === 0) {
    return;
  }
  const along = { x: (tip.x - from.x) / length, y: (tip.y - from.y) / length };
  const base = { x: tip.x - along.x * ARROW_LENGTH, y: tip.y - along.y * ARROW_LENGTH };
  context.beginPath();
  context.moveTo(tip.x, tip.y);
  context.lineTo(base.x - along.y * ARROW_HALF_WIDTH, base.y + along.x * ARROW_HALF_WIDTH);
  context.lineTo(base.x + along.y * ARROW_HALF_WIDTH, base.y - along.x * ARROW_HALF_WIDTH);
  context.closePath();
  context.fillStyle = ELEMENT_COLOR;
  context.fill();
}

function drawConnection(
  context: DrawingContext,
  connection: Connection,
  document: DiagramDocument,
): void {
  const path = tidyPath(connection, document);
  tracePath(context, path);
  context.strokeStyle = ELEMENT_COLOR;
  context.lineWidth = ELEMENT_WIDTH;
  context.stroke();

  const last = path.length - 1;
  if (connection.direction !== 'undirected' && last >= 1) {
    drawArrowhead(context, path[last - 1]!, path[last]!);
  }
  if (connection.direction === 'bidirectional' && last >= 1) {
    drawArrowhead(context, path[1]!, path[0]!);
  }

  if (connection.label !== null) {
    const middle = pathMidpoint(path);
    const width = context.measureText(connection.label).width + LABEL_PADDING;
    context.fillStyle = LABEL_BACKGROUND;
    context.fillRect(middle.x - width / 2, middle.y - 10, width, 20);
    context.fillStyle = LABEL_COLOR;
    context.fillText(connection.label, middle.x, middle.y);
  }
}

/**
 * Redraws the document layer: connections, then nodes over their ends, then the sketch ink
 * of every stroke that is not converted, on top so that it is never hidden (FR-016). Called
 * only when the document changes.
 */
export function drawDocument(context: DrawingContext, document: DiagramDocument, size: Size): void {
  clearLayer(context, size);
  context.font = LABEL_FONT;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineCap = 'round';
  context.lineJoin = 'round';

  for (const connection of document.connections) {
    drawConnection(context, connection, document);
  }
  for (const node of document.nodes) {
    drawNode(context, node);
  }

  useInk(context);
  for (const stroke of sketchStrokes(document)) {
    tracePath(context, stroke.points);
    context.stroke();
  }
}
