// Saving and reopening loses nothing (FR-038 to FR-040, SC-005): the reopened session is the
// saved one, and undo and redo carry on from it exactly as they would have.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { generateMermaid } from '../../src/core/mermaid';
import { redo, undo, type EditState } from '../../src/core/model';
import { parseSavedResult, serialize } from '../../src/core/persistence';
import { runSteps, session, steps } from '../support/arbitraries';
import { sampleState, unwrap } from '../support/builders';

function reopen(state: EditState): EditState {
  const result = parseSavedResult(serialize(state));
  if (!result.ok) {
    throw new Error(`the saved result was refused at check ${result.check}: ${result.detail}`);
  }
  return result.value;
}

describe('saving and reopening', () => {
  it('gives back the same document and history', async () => {
    await fc.assert(
      fc.property(session(), (state) => {
        expect(reopen(state)).toEqual(state);
      }),
    );
  });

  it('gives back a session in which late arrowheads amended connections, step for step', async () => {
    // From two nodes and their connection, so that most sessions amend it (002 FR-073).
    await fc.assert(
      fc.property(steps(), (chosen) => {
        const state = runSteps(chosen, sampleState());
        let original = state;
        let reopened = reopen(state);
        expect(reopened).toEqual(original);
        while (original.history.undo.length > 0) {
          original = unwrap(undo(original));
          reopened = unwrap(undo(reopened));
          expect(reopened).toEqual(original);
        }
      }),
    );
  });

  it('gives a file with the same content when a reopened session is saved again', async () => {
    await fc.assert(
      fc.property(session(), (state) => {
        // The same values; the order of the keys inside the file is not part of the format.
        expect(JSON.parse(serialize(reopen(state)))).toEqual(JSON.parse(serialize(state)));
      }),
    );
  });

  it('stores the Mermaid text of the diagram in the file', async () => {
    await fc.assert(
      fc.property(session(), (state) => {
        const file = JSON.parse(serialize(state)) as { mermaid: unknown };
        expect(file.mermaid).toBe(generateMermaid(state.document));
      }),
    );
  });

  it('undoes step by step to the same documents before and after reopening', async () => {
    await fc.assert(
      fc.property(session(), (state) => {
        let original = state;
        let reopened = reopen(state);
        while (original.history.undo.length > 0) {
          original = unwrap(undo(original));
          reopened = unwrap(undo(reopened));
          expect(reopened).toEqual(original);
        }
        expect(reopened.history.undo).toHaveLength(0);
      }),
    );
  });

  it('redoes step by step to the same documents before and after reopening', async () => {
    await fc.assert(
      fc.property(session(), (state) => {
        let original = state;
        let reopened = reopen(state);
        while (original.history.redo.length > 0) {
          original = unwrap(redo(original));
          reopened = unwrap(redo(reopened));
          expect(reopened).toEqual(original);
        }
        expect(reopened.history.redo).toHaveLength(0);
      }),
    );
  });

  it('carries on with new changes identically after reopening', async () => {
    await fc.assert(
      fc.property(steps({ history: true, maxLength: 20 }), steps(), (first, more) => {
        const state = runSteps(first);
        expect(runSteps(more, reopen(state))).toEqual(runSteps(more, state));
      }),
    );
  });
});
