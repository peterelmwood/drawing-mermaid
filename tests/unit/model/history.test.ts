import { describe, expect, it } from 'vitest';
import {
  emptyDocument,
  emptyState,
  historyProblem,
  perform,
  redo,
  undo,
  type Command,
  type EditState,
} from '../../../src/core/model';
import {
  box,
  conversion,
  errorOf,
  node,
  performAll,
  pts,
  sampleAmendment,
  sampleDocument,
  sampleState,
  stroke,
  unwrap,
} from '../../support/builders';

const line = pts([0, 0], [10, 0], [10, 10]);
const first: Command = { kind: 'addStroke', stroke: stroke(1, line) };
const second: Command = { kind: 'addStroke', stroke: stroke(2, line) };
const convert: Command = {
  kind: 'convert',
  conversion: conversion(1, [1], [1]),
  nodes: [node(1, 'rectangle', box(0, 0, 10, 10), [1])],
  connections: [],
  amendments: [],
};

describe('emptyState', () => {
  it('is an empty document with no history', () => {
    expect(emptyState()).toEqual({ document: emptyDocument(), history: { undo: [], redo: [] } });
  });
});

describe('perform', () => {
  it('applies the command and makes it the next thing to undo', () => {
    const state = unwrap(perform(emptyState(), first));
    expect(state.document.strokes).toEqual([stroke(1, line)]);
    expect(state.history).toEqual({ undo: [first], redo: [] });
  });

  it('keeps earlier commands in order', () => {
    const state = performAll(emptyState(), [first, second]);
    expect(state.history.undo).toEqual([first, second]);
  });

  it('discards what could have been redone', () => {
    const undone = unwrap(undo(performAll(emptyState(), [first, second])));
    expect(undone.history.redo).toHaveLength(1);
    const state = unwrap(perform(undone, second));
    expect(state.history).toEqual({ undo: [first, second], redo: [] });
  });

  it('changes nothing when the command is refused', () => {
    const state = unwrap(perform(emptyState(), first));
    expect(errorOf(perform(state, first))).toBe('stroke s1 is not the next stroke');
  });
});

describe('undo', () => {
  it('reverts the most recent command and makes it the next thing to redo', () => {
    const state = performAll(emptyState(), [first, second]);
    const undone = unwrap(undo(state));
    expect(undone.document.strokes).toEqual([stroke(1, line)]);
    expect(undone.history).toEqual({ undo: [first], redo: [second] });
  });

  it('stacks several undone commands with the next to redo last', () => {
    const state = performAll(emptyState(), [first, second]);
    const undone = unwrap(undo(unwrap(undo(state))));
    expect(undone.document).toEqual(emptyDocument());
    expect(undone.history).toEqual({ undo: [], redo: [second, first] });
  });

  it('reports when there is nothing to undo', () => {
    expect(errorOf(undo(emptyState()))).toBe('there is nothing to undo');
  });

  it('returns a conversion to held sketch strokes', () => {
    const state = performAll(emptyState(), [first, convert]);
    const undone = unwrap(undo(state));
    expect(undone.document.nodes).toEqual([]);
    expect(undone.document.strokes).toEqual([stroke(1, line, true)]);
    expect(undone.history).toEqual({ undo: [first], redo: [convert] });
  });

  it('fails without changing anything when the command cannot be reverted', () => {
    const broken: EditState = {
      document: emptyDocument(),
      history: { undo: [first], redo: [] },
    };
    expect(errorOf(undo(broken))).toBe('stroke s1 is not the most recent stroke');
  });
});

describe('redo', () => {
  it('applies the command that was undone most recently', () => {
    const state = performAll(emptyState(), [first, second]);
    const redone = unwrap(redo(unwrap(undo(state))));
    expect(redone).toEqual(state);
  });

  it('redoes in the reverse order of undoing', () => {
    const state = performAll(emptyState(), [first, second]);
    const undone = unwrap(undo(unwrap(undo(state))));
    const once = unwrap(redo(undone));
    expect(once.document.strokes.map((s) => s.id)).toEqual(['s1']);
    expect(once.history).toEqual({ undo: [first], redo: [second] });
    expect(unwrap(redo(once))).toEqual(state);
  });

  it('reports when there is nothing to redo', () => {
    expect(errorOf(redo(emptyState()))).toBe('there is nothing to redo');
  });

  it('restores a conversion exactly, without running recognition', () => {
    const state = performAll(emptyState(), [first, convert]);
    expect(unwrap(redo(unwrap(undo(state))))).toEqual(state);
  });

  it('restores a stroke as held when it was held at the time it was undone', () => {
    // Draw, convert, undo the conversion (the stroke is now held), undo the stroke.
    const state = performAll(emptyState(), [first, convert]);
    const sketch = unwrap(undo(state));
    const blank = unwrap(undo(sketch));
    expect(blank.document).toEqual(emptyDocument());
    // Redo brings the stroke back held, exactly as it was, and then the conversion.
    const again = unwrap(redo(blank));
    expect(again.document).toEqual(sketch.document);
    expect(again.document.strokes[0]?.held).toBe(true);
    expect(unwrap(redo(again)).document).toEqual(state.document);
  });

  it('fails without changing anything when the command cannot be applied', () => {
    const broken: EditState = {
      document: emptyDocument(),
      history: { undo: [], redo: [second] },
    };
    expect(errorOf(redo(broken))).toBe('stroke s2 is not the next stroke');
  });
});

describe('historyProblem', () => {
  it('finds no problem in a history that produced its document', () => {
    expect(historyProblem(sampleState())).toBeNull();
    expect(historyProblem(emptyState())).toBeNull();
  });

  it('finds no problem after undoing some steps', () => {
    const undone = unwrap(undo(unwrap(undo(sampleState()))));
    expect(undone.history.redo).toHaveLength(2);
    expect(historyProblem(undone)).toBeNull();
  });

  it('reports an undo step that cannot be reverted, counting steps from 1', () => {
    const state = sampleState();
    // Without the last step (drawing s5), the fifth step (drawing s4) cannot be reverted.
    const broken: EditState = {
      document: state.document,
      history: { undo: state.history.undo.slice(0, -1), redo: [] },
    };
    expect(historyProblem(broken)).toBe(
      'undo step 5 cannot be reverted: stroke s4 is not the most recent stroke',
    );
    // Without the sixth step (the second conversion), the stroke of step 5 is still converted.
    const steps = state.history.undo;
    const skipped: EditState = {
      document: state.document,
      history: { undo: [...steps.slice(0, 5), ...steps.slice(6)], redo: [] },
    };
    expect(historyProblem(skipped)).toBe('undo step 5 cannot be reverted: stroke s4 is converted');
  });

  it('reports a history that does not account for the whole document', () => {
    const state = sampleState();
    const broken: EditState = {
      document: state.document,
      history: { undo: state.history.undo.slice(1), redo: [] },
    };
    expect(historyProblem(broken)).toBe('the undo history does not lead back to an empty drawing');
  });

  it('reports a document with content but no history', () => {
    expect(historyProblem({ document: sampleDocument(), history: { undo: [], redo: [] } })).toBe(
      'the undo history does not lead back to an empty drawing',
    );
  });

  it('reports counters that the history does not explain', () => {
    const state = performAll(emptyState(), [first]);
    const broken: EditState = {
      document: { ...state.document, nextIds: { ...state.document.nextIds, node: 4 } },
      history: state.history,
    };
    expect(historyProblem(broken)).toBe('the undo history does not lead back to an empty drawing');
  });

  it('reports a redo step that cannot be applied, counting steps from 1', () => {
    const state = performAll(emptyState(), [first]);
    const broken: EditState = {
      document: state.document,
      history: { undo: state.history.undo, redo: [second, first] },
    };
    expect(historyProblem(broken)).toBe(
      'redo step 2 cannot be applied: stroke s1 is not the next stroke',
    );
  });

  it('applies redo steps in order, last first', () => {
    const third: Command = { kind: 'addStroke', stroke: stroke(3, line) };
    const state = performAll(emptyState(), [first]);
    const good: EditState = {
      document: state.document,
      history: { undo: state.history.undo, redo: [third, second] },
    };
    expect(historyProblem(good)).toBeNull();
    const bad: EditState = {
      document: state.document,
      history: { undo: state.history.undo, redo: [second, third] },
    };
    expect(historyProblem(bad)).toBe(
      'redo step 2 cannot be applied: stroke s3 is not the next stroke',
    );
  });
});

// specs/002-recognition-gaps: a late arrowhead amends a connection inside a conversion.
describe('a conversion that amends a connection', () => {
  const amendment = sampleAmendment();
  const { before, after } = amendment.amendments[0]!;

  it('is one undo step: undo puts the connection back and holds the arrowhead stroke', () => {
    const amended = unwrap(perform(sampleState(), amendment));
    expect(amended.document.connections).toEqual([after]);
    const undone = unwrap(undo(amended));
    expect(undone.document.connections).toEqual([before]);
    expect(undone.document.strokes.find((s) => s.id === 's5')!.held).toBe(true);
    expect(undone.document.conversions).toEqual(sampleDocument().conversions);
    expect(undone.history.undo).toEqual(sampleState().history.undo);
    expect(undone.history.redo).toEqual([amendment]);
  });

  it('is redone exactly, without a recognizer', () => {
    const amended = unwrap(perform(sampleState(), amendment));
    const redone = unwrap(redo(unwrap(undo(amended))));
    expect(redone).toEqual(amended);
    expect(redone.document.strokes.every((s) => !s.held)).toBe(true);
  });

  it('is undone before the conversion that created the connection', () => {
    const amended = unwrap(perform(sampleState(), amendment));
    // The amendment, stroke s5, then the conversion that created e1.
    const back = unwrap(undo(unwrap(undo(unwrap(undo(amended))))));
    expect(back.document.connections).toEqual([]);
    expect(back.history.redo).toHaveLength(3);
    // And everything comes back in order. (The history now remembers that s5 was held when
    // its drawing was undone, so only the documents are compared.)
    const again = unwrap(redo(unwrap(redo(unwrap(redo(back))))));
    expect(again.document).toEqual(amended.document);
    expect(historyProblem(again)).toBeNull();
  });

  it('keeps a label that was set before the arrowhead was drawn, and one set after it', () => {
    const labelled = unwrap(
      perform(sampleState(), { kind: 'setLabel', elementId: 'e1', before: null, after: 'yes' }),
    );
    const command = {
      ...amendment,
      amendments: [{ before: { ...before, label: 'yes' }, after: { ...after, label: 'yes' } }],
    };
    const amended = unwrap(perform(labelled, command));
    expect(amended.document.connections[0]).toEqual({ ...after, label: 'yes' });
    const relabelled = unwrap(
      perform(amended, { kind: 'setLabel', elementId: 'e1', before: 'yes', after: 'no' }),
    );
    // The later label is undone first, so the amendment finds the connection as it left it.
    const undone = unwrap(undo(unwrap(undo(relabelled))));
    expect(undone.document.connections[0]).toEqual({ ...before, label: 'yes' });
    expect(historyProblem(relabelled)).toBeNull();
  });

  it('is a history that produces its document', () => {
    const amended = unwrap(perform(sampleState(), amendment));
    expect(historyProblem(amended)).toBeNull();
    expect(historyProblem(unwrap(undo(amended)))).toBeNull();
  });

  it('is reported when the history does not explain the amended connection', () => {
    const amended = unwrap(perform(sampleState(), amendment));
    // The document says e1 was amended; the history's command says something else happened.
    const other = {
      ...amendment,
      amendments: [{ before, after: { ...after, direction: 'directed' as const } }],
    };
    const state: EditState = {
      document: amended.document,
      history: { undo: [...amended.history.undo.slice(0, -1), other], redo: [] },
    };
    expect(historyProblem(state)).toBe(
      `undo step ${state.history.undo.length} cannot be reverted: a connection that conversion c3 amended has changed`,
    );
  });
});
