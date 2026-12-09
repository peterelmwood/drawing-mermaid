import type { Bounds, Vec } from '../geometry';

// The entities of specs/001-sketch-to-mermaid/data-model.md, as changed by
// specs/002-recognition-gaps/data-model.md. All values are immutable.
// `DiagramNode` and `DiagramDocument` are the data model's Node and Document; they carry a
// prefix here so they cannot be confused with the browser's own Node and Document types.

/** One sampled position of a stroke. `t` is milliseconds since the stroke began. */
export interface Point {
  readonly x: number;
  readonly y: number;
  readonly t: number;
}

/** One continuous mark from pointer down to pointer up. */
export interface Stroke {
  readonly id: string;
  readonly points: readonly Point[];
  /** True once a conversion of this stroke has been undone; held strokes are never converted. */
  readonly held: boolean;
}

export type NodeShape = 'rectangle' | 'rounded' | 'diamond' | 'circle' | 'hexagon';

/** A converted flowchart node. */
export interface DiagramNode {
  readonly id: string;
  readonly shape: NodeShape;
  readonly bounds: Bounds;
  /** `null` means "show the placeholder name". */
  readonly label: string | null;
  readonly strokeIds: readonly string[];
}

export type ConnectionDirection = 'directed' | 'bidirectional' | 'undirected';

/** A converted link between two different nodes. */
export interface Connection {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly direction: ConnectionDirection;
  /** `null` means no label. */
  readonly label: string | null;
  /** The shaft from the `from` end to the `to` end, simplified. */
  readonly path: readonly Vec[];
  readonly strokeIds: readonly string[];
}

/**
 * One existing connection as a conversion changed it: an arrowhead drawn after the line was
 * converted joined it. Both sides are kept so that undo and redo are exact.
 */
export interface ConnectionAmendment {
  /** The connection as it was in the document before the conversion. */
  readonly before: Connection;
  /** The same connection (same id, same label) after the conversion. */
  readonly after: Connection;
}

/** The record of one automatic conversion: which strokes became, or joined, which elements. */
export interface Conversion {
  readonly id: string;
  /** Every stroke converted in this step, each once: those of the elements it created and those it added to the connections it amended. */
  readonly strokeIds: readonly string[];
  /** The nodes created in this step. */
  readonly nodeIds: readonly string[];
  /** The connections created in this step. */
  readonly connectionIds: readonly string[];
  /** Connections created earlier to which this step added strokes, in document order. */
  readonly amendedConnectionIds: readonly string[];
}

/** The next unused number for each kind of identifier. */
export interface NextIds {
  readonly stroke: number;
  readonly node: number;
  readonly connection: number;
  readonly conversion: number;
}

export interface DiagramDocument {
  readonly strokes: readonly Stroke[];
  readonly nodes: readonly DiagramNode[];
  readonly connections: readonly Connection[];
  readonly conversions: readonly Conversion[];
  readonly nextIds: NextIds;
}

export interface AddStrokeCommand {
  readonly kind: 'addStroke';
  readonly stroke: Stroke;
}

export interface ConvertCommand {
  readonly kind: 'convert';
  readonly conversion: Conversion;
  readonly nodes: readonly DiagramNode[];
  readonly connections: readonly Connection[];
  /** The existing connections this conversion changed, in document order. */
  readonly amendments: readonly ConnectionAmendment[];
}

export interface SetLabelCommand {
  readonly kind: 'setLabel';
  readonly elementId: string;
  readonly before: string | null;
  readonly after: string | null;
}

/** A reversible change; the unit of undo and redo. */
export type Command = AddStrokeCommand | ConvertCommand | SetLabelCommand;

export interface History {
  /** Most recent last. */
  readonly undo: readonly Command[];
  /** Next to redo last. */
  readonly redo: readonly Command[];
}

/** A document together with the history that produced it. This is what gets saved. */
export interface EditState {
  readonly document: DiagramDocument;
  readonly history: History;
}

/** The outcome of an operation that can be refused: a value, or the reason it was refused. */
export type Result<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };
