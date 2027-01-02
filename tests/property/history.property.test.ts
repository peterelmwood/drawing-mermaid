// The laws of undo and redo (data-model.md, History; constitution Principles II and III):
// strokes are the source of truth, and every change can be taken back exactly.

import * as fc from 'fast-check';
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
import { sampleState, unwrap } from '../support/builders';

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
  it('keeps the document and its history valid after every step', async () => {
    await fc.assert(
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

  it('redo after undo restores the same document', async () => {
    await fc.assert(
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

  it('undo after redo restores the same document and history', async () => {
    await fc.assert(
      fc.property(session(), (state) => {
        fc.pre(state.history.redo.length > 0);
        const back = unwrap(undo(unwrap(redo(state))));
        expect(back).toEqual(state);
      }),
    );
  });

  it('undoing a conversion gives back exactly the strokes that were drawn, held as sketch', async () => {
    await fc.assert(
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

  it('changes the set of strokes only by drawing a stroke, or undoing or redoing that', async () => {
    await fc.assert(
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

  it('never loses a stroke to a conversion or a label', async () => {
    await fc.assert(
      fc.property(steps({ history: false }), (chosen) => {
        const drawn = chosen.filter((next) => next.kind === 'stroke');
        const state = runSteps(chosen);
        expect(state.document.strokes.map((stroke) => stroke.points)).toEqual(
          drawn.map((next) => next.points),
        );
      }),
    );
  });

  it('reaches the empty document when everything is undone', async () => {
    await fc.assert(
      fc.property(session(), (state) => {
        const start = undoAll(state);
        expect(start.document).toEqual(emptyDocument());
        expect(start.history.undo).toHaveLength(0);
      }),
    );
  });

  it('arrives at the same document again when everything is undone and then redone', async () => {
    await fc.assert(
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

  // specs/002-recognition-gaps (FR-053, FR-054, FR-075): a late arrowhead amends a connection
  // inside a conversion. Whatever else happens, the connection stays the one it was.
  describe('a conversion that amends connections', () => {
    // Sessions that start from two nodes, the connection between them and a loose stroke, so
    // that a late arrowhead has something to join from the first step on.
    const start = sampleState();

    it('is generated often enough for these laws to mean something', async () => {
      const sampled = await fc.sample(steps(), { numRuns: 300, seed: 2 });
      const amending = sampled.filter((chosen) =>
        runSteps(chosen, start).history.undo.some(
          (command) => command.kind === 'convert' && command.amendments.length > 0,
        ),
      );
      expect(amending.length).toBeGreaterThan(30);
    });

    it('never changes how many connections there are, their order, their ids or their labels', async () => {
      await fc.assert(
        fc.property(steps(), (chosen) => {
          let state = start;
          for (const next of chosen) {
            const before = state.document;
            const outcome = runStep(state, next);
            state = outcome.state;
            const command = outcome.command;
            if (command?.kind !== 'convert' || command.amendments.length === 0) {
              continue;
            }
            const created = command.connections.map((link) => link.id);
            const identity = (document: DiagramDocument): unknown =>
              document.connections
                .filter((link) => !created.includes(link.id))
                .map((link) => ({ id: link.id, label: link.label }));
            expect(identity(state.document)).toEqual(identity(before));
            // The connections that the conversion created are the last ones, in its order.
            if (outcome.action !== 'undo') {
              expect(state.document.connections.slice(-created.length || Infinity)).toEqual(
                command.connections,
              );
            }
          }
        }),
      );
    });

    it('only adds strokes and arrowheads to a connection, and keeps the two nodes it joins', async () => {
      await fc.assert(
        fc.property(steps(), (chosen) => {
          const state = runSteps(chosen, start);
          expect(historyProblem(state)).toBeNull();
          for (const command of [...state.history.undo, ...state.history.redo]) {
            if (command.kind !== 'convert') {
              continue;
            }
            expect(command.conversion.amendedConnectionIds).toEqual(
              command.amendments.map((amendment) => amendment.before.id),
            );
            for (const { before, after } of command.amendments) {
              expect(after.id).toBe(before.id);
              expect(after.label).toBe(before.label);
              expect(after.strokeIds.slice(0, before.strokeIds.length)).toEqual(before.strokeIds);
              expect(after.strokeIds.length).toBeGreaterThan(before.strokeIds.length);
              expect([after.from, after.to].sort()).toEqual([before.from, before.to].sort());
              expect(after.direction).not.toBe('undirected');
              if (before.direction === 'bidirectional') {
                expect(after.direction).toBe('bidirectional');
              }
              for (const added of after.strokeIds.slice(before.strokeIds.length)) {
                expect(command.conversion.strokeIds).toContain(added);
              }
            }
          }
        }),
      );
    });

    it('is undone to exactly the connections there were, with the added strokes held', async () => {
      await fc.assert(
        fc.property(steps(), (chosen) => {
          let state = start;
          for (const next of chosen) {
            const outcome = runStep(state, next);
            state = outcome.state;
            const command = outcome.command;
            if (command?.kind !== 'convert' || command.amendments.length === 0) {
              continue;
            }
            const side = outcome.action === 'undo' ? 'before' : 'after';
            for (const amendment of command.amendments) {
              const now = state.document.connections.find(
                (link) => link.id === amendment.before.id,
              );
              expect(now).toEqual(amendment[side]);
            }
            if (outcome.action === 'undo') {
              for (const { before, after } of command.amendments) {
                for (const added of after.strokeIds.slice(before.strokeIds.length)) {
                  expect(state.document.strokes.find((s) => s.id === added)!.held).toBe(true);
                }
              }
            }
          }
        }),
      );
    });
  });

  it('empties the redo stack when a new change is made', async () => {
    await fc.assert(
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
