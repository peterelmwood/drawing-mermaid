/** What the toolbar's buttons do. */
export interface ToolbarHandlers {
  readonly undo: () => void;
  readonly redo: () => void;
  readonly newDrawing: () => void;
  readonly open: () => void;
  readonly save: () => void;
  readonly copy: () => void;
}

/** What the toolbar shows about the drawing. */
export interface ToolbarState {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Whether anything has been converted, so that there is Mermaid text to copy. */
  readonly canCopy: boolean;
  /** Whether there are unsaved changes. */
  readonly dirty: boolean;
}

export interface Toolbar {
  update(state: ToolbarState): void;
}

/**
 * The element with a test id, which the page is required to have (contracts/ui-contract.md).
 * `kind` says what sort of element it must be; any element will do when it is left out.
 */
export function byTestId(root: ParentNode, testId: string): HTMLElement;
export function byTestId<T extends HTMLElement>(
  root: ParentNode,
  testId: string,
  kind: new () => T,
): T;
export function byTestId(
  root: ParentNode,
  testId: string,
  kind: new () => HTMLElement = HTMLElement,
): HTMLElement {
  const element = root.querySelector(`[data-testid="${testId}"]`);
  if (!(element instanceof kind)) {
    throw new Error(`the page has no ${kind.name} with the test id "${testId}"`);
  }
  return element;
}

/**
 * Binds the command buttons. A command that is not available is disabled, which is how the
 * interface shows that there is nothing to undo, redo or copy (FR-036).
 */
export function createToolbar(root: ParentNode, handlers: ToolbarHandlers): Toolbar {
  const undo = byTestId(root, 'undo', HTMLButtonElement);
  const redo = byTestId(root, 'redo', HTMLButtonElement);
  const copy = byTestId(root, 'copy', HTMLButtonElement);
  const unsaved = byTestId(root, 'unsaved');

  undo.addEventListener('click', handlers.undo);
  redo.addEventListener('click', handlers.redo);
  copy.addEventListener('click', handlers.copy);
  byTestId(root, 'new').addEventListener('click', handlers.newDrawing);
  byTestId(root, 'open').addEventListener('click', handlers.open);
  byTestId(root, 'save').addEventListener('click', handlers.save);

  return {
    update(state) {
      undo.disabled = !state.canUndo;
      redo.disabled = !state.canRedo;
      copy.disabled = !state.canCopy;
      unsaved.hidden = !state.dirty;
    },
  };
}
