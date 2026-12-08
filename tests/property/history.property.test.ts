// The laws of undo and redo (data-model.md, History; constitution Principles II and III):
// strokes are the source of truth, and every change can be taken back exactly.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  emptyDocument,
  emptyState,
  historyProblem,
  redo,
  undo,
  validateDocument,
  type DiagramDocument,
  type EditState,
} from '../../src/core/model';
import { runStep, runSteps, session, steps } from '../support/arbitraries';
import { unwrap } from '../support/builders';

/** Each stroke's identity and ink, without the hold flag (which undo may set). */
function ink(document: DiagramDocument): unknown {
  return document.strokes.map((stroke) => ({ id: stroke.id, points: stroke.points }));
}

function undoAll(state: EditState): EditState {
  let current = state;
  while (current.history.undo.length > 0) {
    current = unwrap(undo(current));
  }
  return current;
}

describe('history laws', () => {
  it('keeps the document and its history valid after every step', () => {
    fc.assert(
      fc.property(steps(), (chosen) => {
        let state = emptyState();
        for (const next of chosen) {
          state = runStep(state, next).state;
          expect(validateDocument(state.document)).toEqual({ ok: true, value: state.document });
          expect(historyProblem(state)).toBeNull();
        }
      }),
    );
  });

  it('redo after undo restores the same document', () => {
    fc.assert(
      fc.property(session(), (state) => {
        fc.pre(state.history.undo.length > 0);
        const back = unwrap(redo(unwrap(undo(state))));
        // The document is exactly as it was, and so is what can be undone and redone from
        // here. (The step itself may differ in one way: a stroke that is redone remembers
        // whether it was held.)
        expect(back.document).toEqual(state.document);
        expect(back.history.redo).toEqual(state.history.redo);
        expect(back.history.undo).toHaveLength(state.history.undo.length);
        expect(back.history.undo.slice(0, -1)).toEqual(state.history.undo.slice(0, -1));
      }),
    );
  });

  it('undo after redo restores the same document and history', () => {
    fc.assert(
      fc.property(session(), (state) => {
        fc.pre(state.history.redo.length > 0);
        const back = unwrap(undo(unwrap(redo(state))));
        expect(back).toEqual(state);
      }),
    );
  });

  it('undoing a conversion gives back exactly the strokes that were drawn, held as sketch', () => {
    fc.assert(
      fc.property(steps(), (chosen) => {
        let state = emptyState();
        for (const next of chosen) {
          const before = state;
          const outcome = runStep(state, next);
          state = outcome.state;
          if (outcome.action !== 'undo' || outcome.command?.kind !== 'convert') {
            continue;
          }
          const { conversion, nodes, connections } = outcome.command;
          // The ink is untouched, the elements are gone, and the strokes will not convert again.
          expect(ink(state.document)).toEqual(ink(before.document));
          const remaining = [...state.document.nodes, ...state.document.connections].map(
            (element) => element.id,
          );
          for (const element of [...nodes, ...connections]) {
            expect(remaining).not.toContain(element.id);
          }
          for (const stroke of state.document.strokes) {
            if (conversion.strokeIds.includes(stroke.id)) {
              expect(stroke.held).toBe(true);
            }
          }
        }
      }),
    );
  });

  it('changes the set of strokes only by drawing a stroke, or undoing or redoing that', () => {
    fc.assert(
      fc.property(steps(), (chosen) => {
        let state = emptyState();
        for (const next of chosen) {
          const before = state;
          const outcome = runStep(state, next);
          state = outcome.state;
          if (outcome.command?.kind !== 'addStroke') {
            expect(ink(state.document)).toEqual(ink(before.document));
          }
        }
      }),
    );
  });

  it('never loses a stroke to a conversion or a label', () => {
    fc.assert(
      fc.property(steps({ history: false }), (chosen) => {
        const drawn = chosen.filter((next) => next.kind === 'stroke');
        const state = runSteps(chosen);
        expect(state.document.strokes.map((stroke) => stroke.points)).toEqual(
          drawn.map((next) => next.points),
        );
      }),
    );
  });

  it('reaches the empty document when everything is undone', () => {
    fc.assert(
      fc.property(session(), (state) => {
        const start = undoAll(state);
        expect(start.document).toEqual(emptyDocument());
        expect(start.history.undo).toHaveLength(0);
      }),
    );
  });

  it('arrives at the same document again when everything is undone and then redone', () => {
    fc.assert(
      fc.property(session(), (state) => {
        let current = undoAll(state);
        while (current.history.redo.length > state.history.redo.length) {
          current = unwrap(redo(current));
        }
        expect(current.document).toEqual(state.document);
        expect(current.history.redo).toEqual(state.history.redo);
        expect(current.history.undo).toHaveLength(state.history.undo.length);
      }),
    );
  });

  it('empties the redo stack when a new change is made', () => {
    fc.assert(
      fc.property(steps(), (chosen) => {
        let state = emptyState();
        for (const next of chosen) {
          const outcome = runStep(state, next);
          state = outcome.state;
          if (outcome.action === 'perform') {
            expect(state.history.redo).toHaveLength(0);
          }
        }
      }),
    );
  });
});
