import { center, type Bounds, type Vec } from '../../core/geometry';
import type { DiagramDocument, ElementRef } from '../../core/model';
import { tidyPath } from '../../core/session';

/** The point halfway along a path, measured along its length. An empty path gives the origin. */
export function pathMidpoint(path: readonly Vec[]): Vec {
  const first = path[0];
  if (first === undefined) {
    return { x: 0, y: 0 };
  }
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.y - path[i - 1]!.y);
  }
  let remaining = total / 2;
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1]!;
    const to = path[i]!;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length > 0 && remaining <= length) {
      const fraction = remaining / length;
      return { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction };
    }
    remaining -= length;
  }
  return first;
}

/** Where an element's label sits: the middle of a node, or halfway along a connection's line. */
export function labelAnchor(ref: ElementRef, document: Pick<DiagramDocument, 'nodes'>): Vec {
  return ref.kind === 'node'
    ? center(ref.element.bounds)
    : pathMidpoint(tidyPath(ref.element, document));
}

export const EDITOR_MIN_WIDTH = 140;
export const EDITOR_HEIGHT = 30;
const EDITOR_MARGIN = 4;

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(value, high));
}

/**
 * The box of the text field that edits an element's label: centred on the label, as wide as
 * a node (and never narrower than a comfortable minimum), and kept inside the canvas.
 */
export function editorBox(
  ref: ElementRef,
  document: Pick<DiagramDocument, 'nodes'>,
  canvas: { readonly width: number; readonly height: number },
): Bounds {
  const anchor = labelAnchor(ref, document);
  const wanted = ref.kind === 'node' ? ref.element.bounds.width : EDITOR_MIN_WIDTH;
  const most = Math.max(EDITOR_MIN_WIDTH, canvas.width - 2 * EDITOR_MARGIN);
  const width = clamp(wanted, EDITOR_MIN_WIDTH, most);
  const x = clamp(
    anchor.x - width / 2,
    EDITOR_MARGIN,
    Math.max(EDITOR_MARGIN, canvas.width - width - EDITOR_MARGIN),
  );
  const y = clamp(
    anchor.y - EDITOR_HEIGHT / 2,
    EDITOR_MARGIN,
    Math.max(EDITOR_MARGIN, canvas.height - EDITOR_HEIGHT - EDITOR_MARGIN),
  );
  return { x, y, width, height: EDITOR_HEIGHT };
}
