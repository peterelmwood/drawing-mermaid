import {
  emptyState,
  fail,
  findElement,
  nextStrokeId,
  ok,
  perform,
  redo as redoState,
  undo as undoState,
  type Command,
  type ConvertCommand,
  type DiagramDocument,
  type EditState,
  type History,
  type Point,
  type Result,
  type Stroke,
} from '../model';
import { recognize as recognizeStrokes } from '../recognition';
import { normalizeLabel } from './labels';

/** What happened to a session, as told to its subscribers. */
export type SessionChange =
  | { readonly kind: 'stroke'; readonly stroke: Stroke }
  | { readonly kind: 'convert'; readonly command: ConvertCommand }
  | { readonly kind: 'label'; readonly elementId: string }
  | { readonly kind: 'undo'; readonly command: Command }
  | { readonly kind: 'redo'; readonly command: Command }
  | { readonly kind: 'load' }
  | { readonly kind: 'reset' }
  | { readonly kind: 'saved' };

export type SessionListener = (change: SessionChange) => void;

/** Finds what the eligible strokes of a document are; `null` when nothing is recognized. */
export type Recognizer = (document: DiagramDocument) => ConvertCommand | null;

/**
 * The state of the running app for one drawing (data-model.md, Session): the document, the
 * history that produced it, and whether there are unsaved changes. Every change goes through
 * here, so the document is valid at all times and subscribers hear of each change once.
 */
export class Session {
  private current: EditState = emptyState();
  private unsaved = false;
  private readonly listeners = new Set<SessionListener>();

  constructor(private readonly recognize: Recognizer = recognizeStrokes) {}

  /** The document and its history: what gets saved. */
  get state(): EditState {
    return this.current;
  }

  get document(): DiagramDocument {
    return this.current.document;
  }

  get history(): History {
    return this.current.history;
  }

  /** Whether anything has changed since the drawing was last saved, opened or started. */
  get dirty(): boolean {
    return this.unsaved;
  }

  get canUndo(): boolean {
    return this.current.history.undo.length > 0;
  }

  get canRedo(): boolean {
    return this.current.history.redo.length > 0;
  }

  /** Calls `listener` after every change. Returns a function that stops the calls. */
  subscribe(listener: SessionListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Adds a finished stroke to the drawing. */
  addStroke(points: readonly Point[]): Result<Stroke> {
    const stroke: Stroke = { id: nextStrokeId(this.current.document), points, held: false };
    const result = this.apply({ kind: 'addStroke', stroke });
    if (!result.ok) {
      return result;
    }
    this.changed({ kind: 'stroke', stroke });
    return ok(stroke);
  }

  /**
   * Runs one automatic conversion over every eligible stroke. Returns the conversion, or
   * `null` when nothing was recognized, in which case nothing changes and no undo step is
   * made (FR-017).
   */
  convert(): ConvertCommand | null {
    const command = this.recognize(this.current.document);
    if (command === null || !this.apply(command).ok) {
      return null;
    }
    this.changed({ kind: 'convert', command });
    return command;
  }

  /**
   * Sets the label of a node or connection from what was typed. Returns whether the label
   * changed; typing the label an element already has changes nothing and makes no undo step.
   */
  setLabel(elementId: string, text: string): Result<boolean> {
    const found = findElement(this.current.document, elementId);
    if (found === null) {
      return fail(`element ${elementId} does not exist`);
    }
    const before = found.element.label;
    const after = normalizeLabel(text);
    if (before === after) {
      return ok(false);
    }
    const result = this.apply({ kind: 'setLabel', elementId, before, after });
    if (!result.ok) {
      return result;
    }
    this.changed({ kind: 'label', elementId });
    return ok(true);
  }

  /** Takes back the most recent change. Returns the command that was reverted. */
  undo(): Result<Command> {
    const command = this.current.history.undo.at(-1);
    if (command === undefined) {
      return fail('there is nothing to undo');
    }
    const result = undoState(this.current);
    if (!result.ok) {
      return result;
    }
    this.current = result.value;
    this.changed({ kind: 'undo', command });
    return ok(command);
  }

  /** Restores the change that was most recently undone. Returns the command that was applied. */
  redo(): Result<Command> {
    const command = this.current.history.redo.at(-1);
    if (command === undefined) {
      return fail('there is nothing to redo');
    }
    const result = redoState(this.current);
    if (!result.ok) {
      return result;
    }
    this.current = result.value;
    this.changed({ kind: 'redo', command });
    return ok(command);
  }

  /** Replaces the drawing with one that was opened from a file. It has no unsaved changes. */
  load(state: EditState): void {
    this.current = state;
    this.unsaved = false;
    this.notify({ kind: 'load' });
  }

  /** Starts a new, empty drawing. It has no unsaved changes. */
  reset(): void {
    this.current = emptyState();
    this.unsaved = false;
    this.notify({ kind: 'reset' });
  }

  /** Records that the drawing as it is now has been saved. */
  markSaved(): void {
    this.unsaved = false;
    this.notify({ kind: 'saved' });
  }

  private apply(command: Command): Result<EditState> {
    const result = perform(this.current, command);
    if (result.ok) {
      this.current = result.value;
    }
    return result;
  }

  private changed(change: SessionChange): void {
    this.unsaved = true;
    this.notify(change);
  }

  private notify(change: SessionChange): void {
    for (const listener of [...this.listeners]) {
      listener(change);
    }
  }
}
