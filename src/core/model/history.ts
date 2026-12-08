import { applyCommand, revertCommand } from './commands';
import { emptyDocument } from './document';
import { structuralEqual } from './equal';
import { fail, ok } from './result';
import type { Command, EditState, Result } from './types';

/** A new drawing: an empty document with nothing to undo or redo. */
export function emptyState(): EditState {
  return { document: emptyDocument(), history: { undo: [], redo: [] } };
}

/** Applies a new command. It becomes the next thing to undo, and nothing can be redone (FR-033). */
export function perform(state: EditState, command: Command): Result<EditState> {
  const applied = applyCommand(state.document, command);
  if (!applied.ok) {
    return applied;
  }
  return ok({
    document: applied.value,
    history: { undo: [...state.history.undo, command], redo: [] },
  });
}

/** Reverts the most recent command and makes it the next thing to redo. */
export function undo(state: EditState): Result<EditState> {
  const command = state.history.undo.at(-1);
  if (command === undefined) {
    return fail('there is nothing to undo');
  }
  const reverted = revertCommand(state.document, command);
  if (!reverted.ok) {
    return reverted;
  }
  // A stroke is redone exactly as it was when it was undone, including whether it is held,
  // so that redo restores the state that was undone (FR-032).
  const current = state.document.strokes.at(-1);
  const redoCommand: Command =
    command.kind === 'addStroke' && current !== undefined
      ? { kind: 'addStroke', stroke: current }
      : command;
  return ok({
    document: reverted.value,
    history: {
      undo: state.history.undo.slice(0, -1),
      redo: [...state.history.redo, redoCommand],
    },
  });
}

/** Applies again the command that was undone most recently. Recognition is not run again. */
export function redo(state: EditState): Result<EditState> {
  const command = state.history.redo.at(-1);
  if (command === undefined) {
    return fail('there is nothing to redo');
  }
  const applied = applyCommand(state.document, command);
  if (!applied.ok) {
    return applied;
  }
  return ok({
    document: applied.value,
    history: {
      undo: [...state.history.undo, command],
      redo: state.history.redo.slice(0, -1),
    },
  });
}

/**
 * Whether the history really is the history of the document: reverting every undo step in
 * turn must succeed and arrive at an empty document, and every redo step must apply in turn.
 * Returns the reason when it is not, or `null`.
 */
export function historyProblem(state: EditState): string | null {
  let document = state.document;
  for (let i = state.history.undo.length - 1; i >= 0; i--) {
    const reverted = revertCommand(document, state.history.undo[i]!);
    if (!reverted.ok) {
      return `undo step ${i + 1} cannot be reverted: ${reverted.error}`;
    }
    document = reverted.value;
  }
  if (!structuralEqual(document, emptyDocument())) {
    return 'the undo history does not lead back to an empty drawing';
  }
  document = state.document;
  for (let i = state.history.redo.length - 1; i >= 0; i--) {
    const applied = applyCommand(document, state.history.redo[i]!);
    if (!applied.ok) {
      return `redo step ${i + 1} cannot be applied: ${applied.error}`;
    }
    document = applied.value;
  }
  return null;
}
