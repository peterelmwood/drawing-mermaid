import { describe, expect, it } from 'vitest';
import {
  emptyDocument,
  emptyState,
  historyProblem,
  validateDocument,
  type Command,
  type ConvertCommand,
  type DiagramDocument,
  type EditState,
} from '../../../src/core/model';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateMermaid } from '../../../src/core/mermaid';
import { parseSavedResult } from '../../../src/core/persistence';
import { recognize } from '../../../src/core/recognition';
import { Session, type Recognizer, type SessionChange } from '../../../src/core/session';
import {
  box,
  conversion,
  errorOf,
  node,
  pts,
  sampleDocument,
  sampleState,
  stroke,
  unwrap,
} from '../../support/builders';
import { createRng, sketchLine, sketchRectangle } from '../../support/sketch';

const line = pts([0, 0], [10, 0], [10, 10]);
const otherLine = pts([20, 20], [40, 20]);

/** Turns stroke s1 into node n1: valid for a drawing that holds exactly that one stroke. */
const firstConversion: ConvertCommand = {
  kind: 'convert',
  conversion: conversion(1, [1], [1]),
  nodes: [node(1, 'rectangle', box(0, 0, 10, 10), [1])],
  connections: [],
  amendments: [],
};

/** A recognizer that gives a fixed answer and remembers the documents it was asked about. */
function fixedRecognizer(answer: ConvertCommand | null): {
  readonly recognize: Recognizer;
  readonly calls: DiagramDocument[];
} {
  const calls: DiagramDocument[] = [];
  return {
    calls,
    recognize: (document) => {
      calls.push(document);
      return answer;
    },
  };
}

const recognizesNothing: Recognizer = () => null;

/** Subscribes to a session and collects every change it reports. */
function listen(session: Session): SessionChange[] {
  const changes: SessionChange[] = [];
  session.subscribe((change) => {
    changes.push(change);
  });
  return changes;
}

/** A session holding one stroke, with a recognizer that turns it into a node. */
function sessionWithStroke(): Session {
  const session = new Session(() => firstConversion);
  unwrap(session.addStroke(line));
  return session;
}

describe('Session', () => {
  describe('a new session', () => {
    it('is an empty drawing with nothing to undo or redo and no unsaved changes', () => {
      const session = new Session(recognizesNothing);
      expect(session.state).toEqual(emptyState());
      expect(session.document).toEqual(emptyDocument());
      expect(session.history).toEqual({ undo: [], redo: [] });
      expect(session.dirty).toBe(false);
      expect(session.canUndo).toBe(false);
      expect(session.canRedo).toBe(false);
    });

    it('gives the document and history of its state', () => {
      const session = new Session(recognizesNothing);
      session.addStroke(line);
      expect(session.document).toBe(session.state.document);
      expect(session.history).toBe(session.state.history);
    });

    it('does not call the recognizer until asked to convert', () => {
      const { recognize, calls } = fixedRecognizer(null);
      const session = new Session(recognize);
      session.addStroke(line);
      expect(calls).toEqual([]);
    });
  });

  describe('addStroke', () => {
    it('adds the stroke with the next id, the given points and not held, and returns it', () => {
      const session = new Session(recognizesNothing);
      const added = unwrap(session.addStroke(line));
      expect(added).toEqual({ id: 's1', points: line, held: false });
      expect(added.points).toBe(line);
      expect(session.document.strokes).toEqual([stroke(1, line)]);
      expect(session.document.strokes[0]).toBe(added);
      expect(session.document.nextIds.stroke).toBe(2);
    });

    it('numbers strokes in the order they are added', () => {
      const session = new Session(recognizesNothing);
      expect(unwrap(session.addStroke(line)).id).toBe('s1');
      expect(unwrap(session.addStroke(otherLine)).id).toBe('s2');
      expect(unwrap(session.addStroke(line)).id).toBe('s3');
      expect(session.document.strokes).toEqual([
        stroke(1, line),
        stroke(2, otherLine),
        stroke(3, line),
      ]);
    });

    it('continues the numbering of a drawing that was opened', () => {
      const session = new Session(recognizesNothing);
      session.load(sampleState());
      expect(unwrap(session.addStroke(line)).id).toBe('s6');
    });

    it('makes one undo step and sets dirty', () => {
      const session = new Session(recognizesNothing);
      const added = unwrap(session.addStroke(line));
      expect(session.history).toEqual({ undo: [{ kind: 'addStroke', stroke: added }], redo: [] });
      expect(session.canUndo).toBe(true);
      expect(session.canRedo).toBe(false);
      expect(session.dirty).toBe(true);
    });

    it('notifies once with the stroke', () => {
      const session = new Session(recognizesNothing);
      const changes = listen(session);
      const added = unwrap(session.addStroke(line));
      expect(changes).toEqual([{ kind: 'stroke', stroke: added }]);
      expect((changes[0] as { stroke: unknown }).stroke).toBe(added);
    });

    it('has already changed the document when it notifies', () => {
      const session = new Session(recognizesNothing);
      const seen: { strokes: number; dirty: boolean; canUndo: boolean }[] = [];
      session.subscribe(() => {
        seen.push({
          strokes: session.document.strokes.length,
          dirty: session.dirty,
          canUndo: session.canUndo,
        });
      });
      session.addStroke(line);
      expect(seen).toEqual([{ strokes: 1, dirty: true, canUndo: true }]);
    });

    it.each([
      ['no points', pts()],
      ['one point', pts([5, 5])],
    ])('refuses a stroke of %s and changes nothing', (_name, points) => {
      const session = new Session(recognizesNothing);
      const changes = listen(session);
      const result = session.addStroke(points);
      expect(result).toEqual({ ok: false, error: 'stroke s1 has fewer than 2 points' });
      expect(session.state).toEqual(emptyState());
      expect(session.canUndo).toBe(false);
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([]);
    });

    it('gives the next stroke the id that a refused stroke did not use', () => {
      const session = new Session(recognizesNothing);
      session.addStroke(line);
      const before = session.state;
      expect(errorOf(session.addStroke(pts([5, 5])))).toBe('stroke s2 has fewer than 2 points');
      expect(session.state).toBe(before);
      expect(unwrap(session.addStroke(otherLine)).id).toBe('s2');
    });

    it('refuses a stroke whose times go backwards, with the reason the model gives', () => {
      const session = new Session(recognizesNothing);
      const result = session.addStroke([
        { x: 0, y: 0, t: 10 },
        { x: 5, y: 5, t: 0 },
      ]);
      expect(errorOf(result)).toBe('stroke s1 has a time that is negative or goes backwards');
      expect(session.dirty).toBe(false);
    });
  });

  describe('convert', () => {
    it('asks the recognizer about the current document', () => {
      const { recognize, calls } = fixedRecognizer(firstConversion);
      const session = new Session(recognize);
      session.addStroke(line);
      const before = session.document;
      session.convert();
      expect(calls).toHaveLength(1);
      expect(calls[0]).toBe(before);
    });

    it('applies the conversion the recognizer returns, and returns it', () => {
      const session = sessionWithStroke();
      expect(session.convert()).toBe(firstConversion);
      expect(session.document).toEqual({
        strokes: [stroke(1, line)],
        nodes: firstConversion.nodes,
        connections: [],
        conversions: [firstConversion.conversion],
        nextIds: { stroke: 2, node: 2, connection: 1, conversion: 2 },
      });
    });

    it('notifies once with the conversion and sets dirty', () => {
      const session = sessionWithStroke();
      session.markSaved();
      const changes = listen(session);
      session.convert();
      expect(changes).toEqual([{ kind: 'convert', command: firstConversion }]);
      expect((changes[0] as { command: unknown }).command).toBe(firstConversion);
      expect(session.dirty).toBe(true);
    });

    it('is one undo step', () => {
      const session = sessionWithStroke();
      const strokeStep = session.history.undo[0];
      session.convert();
      expect(session.history).toEqual({ undo: [strokeStep, firstConversion], redo: [] });
      expect(unwrap(session.undo())).toBe(firstConversion);
      expect(session.document.nodes).toEqual([]);
      expect(session.history.undo).toEqual([strokeStep]);
    });

    it('returns null and changes nothing when nothing is recognized (FR-017)', () => {
      const { recognize, calls } = fixedRecognizer(null);
      const session = new Session(recognize);
      session.addStroke(line);
      session.markSaved();
      const before = session.state;
      const changes = listen(session);

      expect(session.convert()).toBeNull();
      expect(calls).toHaveLength(1);
      expect(session.state).toBe(before);
      expect(session.history.undo).toHaveLength(1);
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([]);
    });

    it('returns null and changes nothing in an empty drawing', () => {
      const session = new Session(recognizesNothing);
      const changes = listen(session);
      expect(session.convert()).toBeNull();
      expect(session.state).toEqual(emptyState());
      expect(session.dirty).toBe(false);
      expect(session.canUndo).toBe(false);
      expect(changes).toEqual([]);
    });

    it('returns null and changes nothing when the model refuses the conversion', () => {
      const refused: ConvertCommand = { ...firstConversion, conversion: conversion(7, [1], [1]) };
      const session = new Session(() => refused);
      session.addStroke(line);
      session.markSaved();
      const before = session.state;
      const changes = listen(session);

      expect(session.convert()).toBeNull();
      expect(session.state).toBe(before);
      expect(session.document.nodes).toEqual([]);
      expect(session.history.undo).toHaveLength(1);
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([]);
    });

    it('returns null when the conversion names a stroke that is not in the drawing', () => {
      const session = new Session(() => firstConversion);
      const changes = listen(session);
      expect(session.convert()).toBeNull();
      expect(session.state).toEqual(emptyState());
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([]);
    });

    it('turns a hand-drawn rectangle into node n1 with the default recognizer', () => {
      const session = new Session();
      for (const points of sketchRectangle(createRng(7), box(100, 100, 160, 90))) {
        unwrap(session.addStroke(points));
      }
      const changes = listen(session);
      const command = session.convert();

      expect(command).not.toBeNull();
      expect(command!.nodes.map((n) => n.id)).toEqual(['n1']);
      expect(session.document.nodes).toHaveLength(1);
      expect(session.document.nodes[0]!.id).toBe('n1');
      expect(session.document.nodes[0]!.shape).toBe('rectangle');
      expect(session.document.nodes[0]!.label).toBeNull();
      expect(session.document.connections).toEqual([]);
      expect(validateDocument(session.document).ok).toBe(true);
      expect(changes).toEqual([{ kind: 'convert', command }]);
      expect(session.history.undo.at(-1)).toBe(command);
    });

    it('recognizes nothing in an empty drawing with the default recognizer', () => {
      const session = new Session();
      expect(session.convert()).toBeNull();
      expect(session.dirty).toBe(false);
    });
  });

  describe('setLabel', () => {
    function loaded(): { session: Session; changes: SessionChange[] } {
      const session = new Session(recognizesNothing);
      session.load(sampleState());
      return { session, changes: listen(session) };
    }

    it('sets the label of a node', () => {
      const { session } = loaded();
      expect(session.setLabel('n1', 'Start')).toEqual({ ok: true, value: true });
      expect(session.document.nodes.map((n) => n.label)).toEqual(['Start', null]);
      expect(session.document.connections[0]!.label).toBeNull();
    });

    it('sets the label of a connection', () => {
      const { session } = loaded();
      expect(session.setLabel('e1', 'yes')).toEqual({ ok: true, value: true });
      expect(session.document.connections[0]!.label).toBe('yes');
      expect(session.document.nodes.map((n) => n.label)).toEqual([null, null]);
    });

    it('applies the label rules to what was typed', () => {
      const { session } = loaded();
      session.setLabel('n2', '   Is it\n ready?  ');
      expect(session.document.nodes[1]!.label).toBe('Is it  ready?');
      session.setLabel('e1', 'x'.repeat(150));
      expect(session.document.connections[0]!.label).toBe('x'.repeat(100));
      expect(validateDocument(session.document).ok).toBe(true);
    });

    it('is one undo step that records the label before and after', () => {
      const { session } = loaded();
      const stepsBefore = session.history.undo.length;
      session.setLabel('n1', ' Start ');
      expect(session.history.undo).toHaveLength(stepsBefore + 1);
      expect(session.history.undo.at(-1)).toEqual({
        kind: 'setLabel',
        elementId: 'n1',
        before: null,
        after: 'Start',
      });
      session.setLabel('n1', 'Begin');
      expect(session.history.undo.at(-1)).toEqual({
        kind: 'setLabel',
        elementId: 'n1',
        before: 'Start',
        after: 'Begin',
      });
      expect(session.history.undo).toHaveLength(stepsBefore + 2);
    });

    it('notifies once with the element and sets dirty', () => {
      const { session, changes } = loaded();
      expect(session.dirty).toBe(false);
      session.setLabel('e1', 'yes');
      expect(changes).toEqual([{ kind: 'label', elementId: 'e1' }]);
      expect(session.dirty).toBe(true);
    });

    it('can be undone and redone', () => {
      const { session } = loaded();
      session.setLabel('n1', 'Start');
      const labelled = session.document;
      unwrap(session.undo());
      expect(session.document).toEqual(sampleDocument());
      unwrap(session.redo());
      expect(session.document).toEqual(labelled);
      expect(session.document.nodes[0]!.label).toBe('Start');
    });

    it('changes nothing when the same label is typed again', () => {
      const { session } = loaded();
      session.setLabel('n1', 'Start');
      session.markSaved();
      const before = session.state;
      const changes = listen(session);

      expect(session.setLabel('n1', 'Start')).toEqual({ ok: true, value: false });
      expect(session.setLabel('n1', '  Start\n')).toEqual({ ok: true, value: false });
      expect(session.state).toBe(before);
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([]);
    });

    it.each([
      ['nothing', ''],
      ['only spaces', '    '],
      ['only a line break', '\n'],
    ])('changes nothing when %s is typed for an element with no label', (_name, text) => {
      const { session, changes } = loaded();
      const before = session.state;
      expect(session.setLabel('n1', text)).toEqual({ ok: true, value: false });
      expect(session.setLabel('e1', text)).toEqual({ ok: true, value: false });
      expect(session.state).toBe(before);
      expect(session.history.undo).toHaveLength(7);
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([]);
    });

    it.each([
      ['nothing', ''],
      ['only spaces', '   '],
    ])('removes the label when %s is typed for a labelled element', (_name, text) => {
      const { session, changes } = loaded();
      session.setLabel('n1', 'Start');
      session.setLabel('e1', 'yes');
      expect(session.setLabel('n1', text)).toEqual({ ok: true, value: true });
      expect(session.setLabel('e1', text)).toEqual({ ok: true, value: true });
      expect(session.document.nodes[0]!.label).toBeNull();
      expect(session.document.connections[0]!.label).toBeNull();
      expect(session.document).toEqual(sampleDocument());
      expect(session.history.undo.at(-1)).toEqual({
        kind: 'setLabel',
        elementId: 'e1',
        before: 'yes',
        after: null,
      });
      expect(changes).toHaveLength(4);
    });

    it.each(['n9', 's1', 'c1', ''])(
      'refuses the unknown element "%s" and changes nothing',
      (elementId) => {
        const { session, changes } = loaded();
        const before = session.state;
        expect(session.setLabel(elementId, 'Start')).toEqual({
          ok: false,
          error: `element ${elementId} does not exist`,
        });
        expect(session.state).toBe(before);
        expect(session.dirty).toBe(false);
        expect(changes).toEqual([]);
      },
    );

    it('refuses any element in an empty drawing', () => {
      const session = new Session(recognizesNothing);
      expect(errorOf(session.setLabel('n1', 'Start'))).toBe('element n1 does not exist');
    });
  });

  describe('undo', () => {
    it('takes back the most recent change and returns its command', () => {
      const session = new Session(recognizesNothing);
      const first = unwrap(session.addStroke(line));
      const second = unwrap(session.addStroke(otherLine));
      const result = session.undo();
      expect(result).toEqual({ ok: true, value: { kind: 'addStroke', stroke: second } });
      expect(session.document.strokes).toEqual([first]);
      expect(session.canUndo).toBe(true);
      expect(session.canRedo).toBe(true);
    });

    it('notifies once with the command and sets dirty', () => {
      const session = new Session(recognizesNothing);
      const added = unwrap(session.addStroke(line));
      session.markSaved();
      const changes = listen(session);
      const command = unwrap(session.undo());
      expect(changes).toEqual([{ kind: 'undo', command: { kind: 'addStroke', stroke: added } }]);
      expect((changes[0] as { command: unknown }).command).toBe(command);
      expect(session.dirty).toBe(true);
    });

    it('returns to the empty drawing when everything is undone', () => {
      const session = sessionWithStroke();
      session.convert();
      unwrap(session.undo());
      unwrap(session.undo());
      expect(session.document).toEqual(emptyDocument());
      expect(session.canUndo).toBe(false);
      expect(session.history.redo).toHaveLength(2);
    });

    it('gives back the sketch of an undone conversion with its strokes held', () => {
      const session = sessionWithStroke();
      session.convert();
      expect(unwrap(session.undo())).toBe(firstConversion);
      expect(session.document).toEqual({
        strokes: [stroke(1, line, true)],
        nodes: [],
        connections: [],
        conversions: [],
        nextIds: { stroke: 2, node: 1, connection: 1, conversion: 1 },
      });
    });

    it('refuses when there is nothing to undo, and changes nothing', () => {
      const session = new Session(recognizesNothing);
      const changes = listen(session);
      expect(session.undo()).toEqual({ ok: false, error: 'there is nothing to undo' });
      expect(session.state).toEqual(emptyState());
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([]);
    });

    it('refuses once every change has been undone', () => {
      const session = new Session(recognizesNothing);
      session.addStroke(line);
      unwrap(session.undo());
      session.markSaved();
      const before = session.state;
      const changes = listen(session);
      expect(errorOf(session.undo())).toBe('there is nothing to undo');
      expect(session.state).toBe(before);
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([]);
    });

    it('returns the reason and changes nothing when the model cannot revert the step', () => {
      // A history that is not the history of its document: only a damaged file could hold it.
      const damaged: EditState = {
        document: emptyDocument(),
        history: { undo: [{ kind: 'addStroke', stroke: stroke(1, line) }], redo: [] },
      };
      const session = new Session(recognizesNothing);
      session.load(damaged);
      const changes = listen(session);

      expect(session.undo()).toEqual({
        ok: false,
        error: 'stroke s1 is not the most recent stroke',
      });
      expect(session.state).toBe(damaged);
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([]);
    });
  });

  describe('redo', () => {
    it('restores the change that was undone and returns its command', () => {
      const session = new Session(recognizesNothing);
      const added = unwrap(session.addStroke(line));
      unwrap(session.undo());
      const result = session.redo();
      expect(result).toEqual({ ok: true, value: { kind: 'addStroke', stroke: added } });
      expect(session.document.strokes).toEqual([added]);
      expect(session.canUndo).toBe(true);
      expect(session.canRedo).toBe(false);
    });

    it('notifies once with the command and sets dirty', () => {
      const session = sessionWithStroke();
      session.convert();
      unwrap(session.undo());
      session.markSaved();
      const changes = listen(session);
      const command = unwrap(session.redo());
      expect(command).toBe(firstConversion);
      expect(changes).toEqual([{ kind: 'redo', command: firstConversion }]);
      expect(session.dirty).toBe(true);
    });

    it('restores exactly the document that was undone', () => {
      const session = sessionWithStroke();
      session.convert();
      session.setLabel('n1', 'Start');
      const converted = session.document;

      unwrap(session.undo());
      unwrap(session.undo());
      unwrap(session.undo());
      expect(session.document).toEqual(emptyDocument());
      unwrap(session.redo());
      unwrap(session.redo());
      unwrap(session.redo());

      expect(session.document).toEqual(converted);
      expect(session.document.strokes[0]!.held).toBe(false);
      expect(session.canRedo).toBe(false);
      expect(historyProblem(session.state)).toBeNull();
    });

    it('redoes several undone changes in the order they were first made', () => {
      const session = new Session(recognizesNothing);
      session.addStroke(line);
      session.addStroke(otherLine);
      unwrap(session.undo());
      unwrap(session.undo());
      expect((unwrap(session.redo()) as { stroke: { id: string } }).stroke.id).toBe('s1');
      expect((unwrap(session.redo()) as { stroke: { id: string } }).stroke.id).toBe('s2');
      expect(session.document.strokes).toEqual([stroke(1, line), stroke(2, otherLine)]);
    });

    it('refuses when there is nothing to redo, and changes nothing', () => {
      const session = new Session(recognizesNothing);
      session.addStroke(line);
      session.markSaved();
      const before = session.state;
      const changes = listen(session);
      expect(session.redo()).toEqual({ ok: false, error: 'there is nothing to redo' });
      expect(session.state).toBe(before);
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([]);
    });

    it('refuses in a new session', () => {
      expect(errorOf(new Session(recognizesNothing).redo())).toBe('there is nothing to redo');
    });

    it('has nothing to redo after a new change follows an undo', () => {
      const session = new Session(recognizesNothing);
      session.addStroke(line);
      session.addStroke(otherLine);
      unwrap(session.undo());
      expect(session.canRedo).toBe(true);

      const added = unwrap(session.addStroke(line));
      expect(added.id).toBe('s2');
      expect(session.canRedo).toBe(false);
      expect(session.history.redo).toEqual([]);
      expect(errorOf(session.redo())).toBe('there is nothing to redo');
      expect(session.document.strokes).toEqual([stroke(1, line), stroke(2, line)]);
    });

    it('has nothing to redo after a label change follows an undo', () => {
      const session = new Session(recognizesNothing);
      session.load(sampleState());
      unwrap(session.undo());
      expect(session.canRedo).toBe(true);
      session.setLabel('n1', 'Start');
      expect(session.canRedo).toBe(false);
    });

    it('returns the reason and changes nothing when the model cannot apply the step', () => {
      const damaged: EditState = {
        document: emptyDocument(),
        history: { undo: [], redo: [{ kind: 'addStroke', stroke: stroke(5, line) }] },
      };
      const session = new Session(recognizesNothing);
      session.load(damaged);
      const changes = listen(session);

      expect(session.redo()).toEqual({ ok: false, error: 'stroke s5 is not the next stroke' });
      expect(session.state).toBe(damaged);
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([]);
    });
  });

  describe('load', () => {
    it('replaces the drawing and its history with the one that was opened', () => {
      const session = new Session(recognizesNothing);
      session.addStroke(line);
      const state = sampleState();
      session.load(state);
      expect(session.state).toBe(state);
      expect(session.document).toBe(state.document);
      expect(session.history).toBe(state.history);
      expect(session.document).toEqual(sampleDocument());
      expect(session.canUndo).toBe(true);
      expect(session.canRedo).toBe(false);
    });

    it('offers redo when the opened drawing has undone changes', () => {
      const session = new Session(recognizesNothing);
      session.addStroke(line);
      unwrap(session.undo());
      const saved = session.state;

      const other = new Session(recognizesNothing);
      other.load(saved);
      expect(other.canUndo).toBe(false);
      expect(other.canRedo).toBe(true);
      unwrap(other.redo());
      expect(other.document.strokes).toEqual([stroke(1, line)]);
    });

    it('clears dirty and notifies once', () => {
      const session = new Session(recognizesNothing);
      session.addStroke(line);
      expect(session.dirty).toBe(true);
      const changes = listen(session);
      session.load(sampleState());
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([{ kind: 'load' }]);
    });

    it('leaves a new session without unsaved changes', () => {
      const session = new Session(recognizesNothing);
      session.load(sampleState());
      expect(session.dirty).toBe(false);
    });
  });

  describe('reset', () => {
    it('starts an empty drawing with nothing to undo or redo', () => {
      const session = new Session(recognizesNothing);
      session.load(sampleState());
      unwrap(session.undo());
      session.reset();
      expect(session.state).toEqual(emptyState());
      expect(session.canUndo).toBe(false);
      expect(session.canRedo).toBe(false);
      expect(unwrap(session.addStroke(line)).id).toBe('s1');
    });

    it('clears dirty and notifies once', () => {
      const session = new Session(recognizesNothing);
      session.addStroke(line);
      const changes = listen(session);
      session.reset();
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([{ kind: 'reset' }]);
    });

    it('leaves a new session without unsaved changes', () => {
      const session = new Session(recognizesNothing);
      session.reset();
      expect(session.dirty).toBe(false);
    });
  });

  describe('markSaved', () => {
    it('clears dirty and notifies once, leaving the document and history alone', () => {
      const session = sessionWithStroke();
      session.convert();
      unwrap(session.undo());
      const before = session.state;
      const changes = listen(session);

      session.markSaved();
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([{ kind: 'saved' }]);
      expect(session.state).toBe(before);
      expect(session.canUndo).toBe(true);
      expect(session.canRedo).toBe(true);
    });

    it('notifies even when there was nothing unsaved', () => {
      const session = new Session(recognizesNothing);
      const changes = listen(session);
      session.markSaved();
      expect(session.dirty).toBe(false);
      expect(changes).toEqual([{ kind: 'saved' }]);
    });
  });

  describe('dirty', () => {
    it('is set by every kind of change and cleared by saving', () => {
      const session = sessionWithStroke();
      expect(session.dirty).toBe(true);
      session.markSaved();
      expect(session.dirty).toBe(false);

      session.convert();
      expect(session.dirty).toBe(true);
      session.markSaved();

      session.setLabel('n1', 'Start');
      expect(session.dirty).toBe(true);
      session.markSaved();

      unwrap(session.undo());
      expect(session.dirty).toBe(true);
      session.markSaved();

      unwrap(session.redo());
      expect(session.dirty).toBe(true);
      session.markSaved();
      expect(session.dirty).toBe(false);
    });

    it('stays set through further changes and through refused ones', () => {
      const session = sessionWithStroke();
      session.addStroke(pts([1, 1]));
      session.setLabel('n9', 'x');
      expect(session.redo().ok).toBe(false);
      expect(session.dirty).toBe(true);
      session.addStroke(otherLine);
      expect(session.dirty).toBe(true);
    });

    it('is still set when undo returns to the drawing as it was saved', () => {
      const session = new Session(recognizesNothing);
      session.addStroke(line);
      unwrap(session.undo());
      expect(session.document).toEqual(emptyDocument());
      expect(session.dirty).toBe(true);
    });

    it('is cleared by opening a drawing and by starting a new one', () => {
      const session = new Session(recognizesNothing);
      session.addStroke(line);
      session.load(sampleState());
      expect(session.dirty).toBe(false);
      session.addStroke(line);
      expect(session.dirty).toBe(true);
      session.reset();
      expect(session.dirty).toBe(false);
    });
  });

  describe('subscribe', () => {
    it('calls every listener once for each change, in the order the changes happen', () => {
      const session = sessionWithStroke();
      const first = listen(session);
      const second = listen(session);

      session.convert();
      session.setLabel('n1', 'Start');
      const undone = unwrap(session.undo());
      const redone = unwrap(session.redo());
      session.markSaved();
      session.load(sampleState());
      session.reset();
      const added = unwrap(session.addStroke(line));

      const expected: SessionChange[] = [
        { kind: 'convert', command: firstConversion },
        { kind: 'label', elementId: 'n1' },
        { kind: 'undo', command: undone },
        { kind: 'redo', command: redone },
        { kind: 'saved' },
        { kind: 'load' },
        { kind: 'reset' },
        { kind: 'stroke', stroke: added },
      ];
      expect(first).toEqual(expected);
      expect(second).toEqual(expected);
    });

    it('stops calling a listener that has unsubscribed, and keeps calling the others', () => {
      const session = new Session(recognizesNothing);
      const first: SessionChange[] = [];
      const unsubscribe = session.subscribe((change) => {
        first.push(change);
      });
      const second = listen(session);

      session.addStroke(line);
      unsubscribe();
      session.addStroke(otherLine);
      session.markSaved();

      expect(first.map((change) => change.kind)).toEqual(['stroke']);
      expect(second.map((change) => change.kind)).toEqual(['stroke', 'stroke', 'saved']);
    });

    it('lets a listener unsubscribe more than once', () => {
      const session = new Session(recognizesNothing);
      const unsubscribe = session.subscribe(() => undefined);
      const changes = listen(session);
      unsubscribe();
      unsubscribe();
      session.markSaved();
      expect(changes).toEqual([{ kind: 'saved' }]);
    });

    it('finishes the round when a listener unsubscribes itself during a notification', () => {
      const session = new Session(recognizesNothing);
      const before = listen(session);
      const own: SessionChange[] = [];
      const unsubscribe = session.subscribe((change) => {
        own.push(change);
        unsubscribe();
      });
      const after = listen(session);

      session.markSaved();
      session.reset();

      expect(own).toEqual([{ kind: 'saved' }]);
      expect(before).toEqual([{ kind: 'saved' }, { kind: 'reset' }]);
      expect(after).toEqual([{ kind: 'saved' }, { kind: 'reset' }]);
    });

    it('finishes the round when a listener unsubscribes another during a notification', () => {
      const session = new Session(recognizesNothing);
      const unsubscribers: (() => void)[] = [];
      const first: SessionChange[] = [];
      session.subscribe((change) => {
        first.push(change);
        unsubscribers.forEach((unsubscribe) => {
          unsubscribe();
        });
      });
      const second: SessionChange[] = [];
      unsubscribers.push(
        session.subscribe((change) => {
          second.push(change);
        }),
      );
      const third = listen(session);

      session.markSaved();
      session.reset();

      // The round that was under way reaches everyone who was subscribed when it began.
      expect(first).toEqual([{ kind: 'saved' }, { kind: 'reset' }]);
      expect(second).toEqual([{ kind: 'saved' }]);
      expect(third).toEqual([{ kind: 'saved' }, { kind: 'reset' }]);
    });

    it('tells a listener that subscribes during a notification only of later changes', () => {
      const session = new Session(recognizesNothing);
      const late: SessionChange[] = [];
      let subscribed = false;
      session.subscribe(() => {
        if (!subscribed) {
          subscribed = true;
          session.subscribe((change) => {
            late.push(change);
          });
        }
      });

      session.markSaved();
      expect(late).toEqual([]);
      session.reset();
      expect(late).toEqual([{ kind: 'reset' }]);
    });
  });

  describe('a whole drawing', () => {
    it('keeps a valid document and a history that leads back to an empty drawing', () => {
      const commands: (Command | null)[] = [];
      const session = sessionWithStroke();
      commands.push(session.convert());
      session.setLabel('n1', 'Start');
      session.addStroke(otherLine);
      unwrap(session.undo());
      unwrap(session.undo());
      unwrap(session.redo());
      session.addStroke(line);

      expect(commands).toEqual([firstConversion]);
      expect(validateDocument(session.document).ok).toBe(true);
      expect(historyProblem(session.state)).toBeNull();
      expect(session.history.undo.map((command) => command.kind)).toEqual([
        'addStroke',
        'convert',
        'setLabel',
        'addStroke',
      ]);
      expect(session.history.redo).toEqual([]);
    });
  });
});

// specs/002-recognition-gaps, User Story 1: a late arrowhead is one conversion, one undo step.
describe('Session: an arrowhead drawn on a connection that exists already', () => {
  /** The real recognizer, counting how often it is asked. */
  function counting(): { readonly recognizer: Recognizer; calls: number } {
    const counter = {
      calls: 0,
      recognizer: (document: DiagramDocument): ConvertCommand | null => {
        counter.calls += 1;
        return recognize(document);
      },
    };
    return counter;
  }

  /** Two rectangles and a plain line between them, drawn by hand and converted. */
  function linkedSession(recognizer: Recognizer): Session {
    const session = new Session(recognizer);
    const rng = createRng(11);
    const strokes = [
      ...sketchRectangle(rng, box(100, 100, 140, 80)),
      ...sketchRectangle(rng, box(100, 320, 140, 80)),
      ...sketchLine(rng, { x: 170, y: 186 }, { x: 170, y: 314 }),
    ];
    for (const points of strokes) {
      unwrap(session.addStroke(points));
    }
    expect(session.convert()).not.toBeNull();
    expect(session.document.connections.map((link) => link.direction)).toEqual(['undirected']);
    return session;
  }

  /** A V at the lower end of that line, pointing at the second rectangle. */
  const head = pts([162, 302], [170, 314], [178, 302]);

  it('amends the connection in one undo step, sets dirty and notifies once (FR-055)', () => {
    const session = linkedSession(recognize);
    unwrap(session.addStroke(head));
    session.markSaved();
    const steps = session.history.undo.length;
    const changes = listen(session);
    const command = session.convert();
    expect(command).not.toBeNull();
    expect(command!.nodes).toEqual([]);
    expect(command!.connections).toEqual([]);
    expect(command!.amendments).toHaveLength(1);
    expect(changes).toEqual([{ kind: 'convert', command }]);
    expect(session.history.undo).toHaveLength(steps + 1);
    expect(session.dirty).toBe(true);
    expect(session.document.connections).toHaveLength(1);
    expect(session.document.connections[0]).toMatchObject({
      id: 'e1',
      from: 'n1',
      to: 'n2',
      direction: 'directed',
      strokeIds: ['s3', 's4'],
    });
    expect(generateMermaid(session.document)).toContain('n1 --> n2');
    expect(historyProblem(session.state)).toBeNull();
  });

  it('gives the line and the ink back with one undo, and recognizes nothing afterwards (FR-054)', () => {
    const session = linkedSession(recognize);
    const before = session.document;
    unwrap(session.addStroke(head));
    session.convert();
    unwrap(session.undo());
    expect(session.document.connections).toEqual(before.connections);
    expect(session.document.conversions).toEqual(before.conversions);
    expect(session.document.strokes.at(-1)).toEqual({ id: 's4', points: head, held: true });
    expect(generateMermaid(session.document)).toContain('n1 --- n2');
    // The arrowhead is held: converting again finds nothing, however often it is tried.
    expect(session.convert()).toBeNull();
    expect(session.convert()).toBeNull();
    expect(session.document.connections).toEqual(before.connections);
  });

  it('restores the amended connection with redo, without asking the recognizer (FR-054)', () => {
    const counter = counting();
    const session = linkedSession(counter.recognizer);
    unwrap(session.addStroke(head));
    session.convert();
    const amended = session.document;
    unwrap(session.undo());
    const asked = counter.calls;
    unwrap(session.redo());
    expect(counter.calls).toBe(asked);
    expect(session.document).toEqual(amended);
    expect(session.document.strokes.every((stroke) => !stroke.held)).toBe(true);
  });

  it('keeps a label through the amendment, its undo and its redo (FR-052)', () => {
    const session = linkedSession(recognize);
    unwrap(session.setLabel('e1', 'yes'));
    unwrap(session.addStroke(head));
    session.convert();
    expect(session.document.connections[0]).toMatchObject({ label: 'yes', direction: 'directed' });
    unwrap(session.undo());
    expect(session.document.connections[0]).toMatchObject({
      label: 'yes',
      direction: 'undirected',
    });
    unwrap(session.redo());
    expect(session.document.connections[0]).toMatchObject({ label: 'yes', direction: 'directed' });
  });

  describe('in a file of the first version that has the arrowhead as ink', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const text = readFileSync(
      join(here, '..', '..', 'fixtures', 'v1', 'late-arrowhead-1.dmd.json'),
      'utf8',
    );

    it('opens without converting anything', () => {
      const counter = counting();
      const session = new Session(counter.recognizer);
      const opened = unwrap(parseSavedResult(text));
      session.load(opened);
      expect(counter.calls).toBe(0);
      expect(session.document).toBe(opened.document);
      expect(session.document.connections.map((link) => link.direction)).toEqual(['undirected']);
      expect(session.document.strokes.map((stroke) => stroke.held)).toEqual([
        false,
        false,
        false,
        false,
      ]);
      expect(session.dirty).toBe(false);
    });

    it('joins the arrowhead to its connection at the next conversion, and one undo takes that back', () => {
      const session = new Session();
      const opened = unwrap(parseSavedResult(text));
      session.load(opened);
      const command = session.convert();
      expect(command).not.toBeNull();
      expect(command!.conversion).toEqual({
        id: 'c2',
        strokeIds: ['s4'],
        nodeIds: [],
        connectionIds: [],
        amendedConnectionIds: ['e1'],
      });
      expect(session.document.connections[0]).toMatchObject({
        id: 'e1',
        from: 'n1',
        to: 'n2',
        direction: 'directed',
        strokeIds: ['s3', 's4'],
      });
      expect(generateMermaid(session.document)).toBe(
        'flowchart TD\n    n1["Node 1"]\n    n2["Node 2"]\n    n1 --> n2',
      );
      unwrap(session.undo());
      expect(session.document.connections).toEqual(opened.document.connections);
      expect(session.document.strokes.at(-1)).toEqual({
        ...opened.document.strokes.at(-1)!,
        held: true,
      });
      expect(session.convert()).toBeNull();
    });
  });
});
