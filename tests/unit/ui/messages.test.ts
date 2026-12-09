// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Command, ConvertCommand } from '../../../src/core/model';
import * as messages from '../../../src/ui/messages';
import {
  CONFIRM_DISCARD,
  COPY_FAILED,
  COPY_SUCCEEDED,
  FILE_UNREADABLE,
  GUIDANCE,
  NEW_STARTED,
  PREVIEW_FAILED,
  describeConversion,
  describeRedo,
  describeUndo,
  opened,
  pauseSet,
  savedAs,
} from '../../../src/ui/messages';
import { box, connection, conversion, node, pts, stroke } from '../../support/builders';

/** A conversion that made this many nodes and connections, and amended this many connections. */
function converted(nodes: number, connections: number, amended = 0): ConvertCommand {
  const numbers = (amount: number): number[] => Array.from({ length: amount }, (_, i) => i + 1);
  return {
    kind: 'convert',
    conversion: conversion(
      1,
      [1],
      numbers(nodes),
      numbers(connections),
      numbers(amended).map((n) => 100 + n),
    ),
    nodes: numbers(nodes).map((n) => node(n, 'rectangle', box(0, n * 100, 80, 40), [n])),
    connections: numbers(connections).map((n) => connection(n, 1, 2, 'directed', [10 + n])),
    amendments: numbers(amended).map((n) => ({
      before: connection(100 + n, 1, 2, 'undirected', [200 + n]),
      after: connection(100 + n, 1, 2, 'directed', [200 + n, 300 + n]),
    })),
  };
}

const addStroke: Command = { kind: 'addStroke', stroke: stroke(1, pts([0, 0], [10, 0])) };
const setLabel: Command = { kind: 'setLabel', elementId: 'n1', before: null, after: 'Start' };

describe('describeConversion', () => {
  it('names one shape in the singular', () => {
    expect(describeConversion(converted(1, 0))).toBe('Converted 1 shape.');
  });

  it('names several shapes in the plural', () => {
    expect(describeConversion(converted(2, 0))).toBe('Converted 2 shapes.');
  });

  it('names one connection in the singular', () => {
    expect(describeConversion(converted(0, 1))).toBe('Converted 1 connection.');
  });

  it('names several connections in the plural', () => {
    expect(describeConversion(converted(0, 2))).toBe('Converted 2 connections.');
  });

  it('names shapes before connections', () => {
    expect(describeConversion(converted(2, 1))).toBe('Converted 2 shapes and 1 connection.');
  });

  it('counts each kind on its own', () => {
    expect(describeConversion(converted(1, 2))).toBe('Converted 1 shape and 2 connections.');
  });

  // specs/002-recognition-gaps/contracts/ui-contract.md, Conversion feedback.
  it.each([
    [2, 1, 0, 'Converted 2 shapes and 1 connection.'],
    [1, 0, 1, 'Converted 1 shape and updated 1 connection.'],
    [0, 0, 1, 'Updated 1 connection.'],
    [0, 0, 2, 'Updated 2 connections.'],
    [0, 1, 1, 'Converted 1 connection and updated 1 connection.'],
    [2, 0, 3, 'Converted 2 shapes and updated 3 connections.'],
    [1, 1, 1, 'Converted 1 shape and 1 connection, and updated 1 connection.'],
    [2, 3, 2, 'Converted 2 shapes and 3 connections, and updated 2 connections.'],
  ])(
    'says what %i shapes, %i connections and %i updated connections came to',
    (nodes, connections, amended, message) => {
      expect(describeConversion(converted(nodes, connections, amended))).toBe(message);
    },
  );

  it('uses the same words for undoing and redoing a conversion that only updated a connection', () => {
    expect(describeUndo(converted(0, 0, 1))).toBe(
      'Undid the conversion. Your strokes are back and will stay as you drew them.',
    );
    expect(describeRedo(converted(0, 0, 1))).toBe('Redid the conversion.');
  });
});

describe('describeUndo', () => {
  it('says that a stroke was undone', () => {
    expect(describeUndo(addStroke)).toBe('Undid the stroke.');
  });

  it('says that a conversion was undone and that the strokes are back', () => {
    expect(describeUndo(converted(1, 0))).toBe(
      'Undid the conversion. Your strokes are back and will stay as you drew them.',
    );
  });

  it('says that a label change was undone', () => {
    expect(describeUndo(setLabel)).toBe('Undid the label change.');
  });
});

describe('describeRedo', () => {
  it('says that a stroke was redone', () => {
    expect(describeRedo(addStroke)).toBe('Redid the stroke.');
  });

  it('says that a conversion was redone', () => {
    expect(describeRedo(converted(1, 0))).toBe('Redid the conversion.');
  });

  it('says that a label change was redone', () => {
    expect(describeRedo(setLabel)).toBe('Redid the label change.');
  });
});

describe('messages with a name or a value in them', () => {
  it('savedAs names the file', () => {
    expect(savedAs('drawing.dmd.json')).toBe('Saved as drawing.dmd.json.');
  });

  it('opened names the file', () => {
    expect(opened('flow.json')).toBe('Opened flow.json.');
  });

  it('pauseSet gives the new duration', () => {
    expect(pauseSet('2.0')).toBe(
      'Your sketch is now converted 2.0 seconds after you stop drawing.',
    );
  });
});

describe('fixed messages', () => {
  const constants = Object.entries(messages).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  );

  it('are all there', () => {
    expect(constants.map(([name]) => name).sort()).toEqual([
      'CONFIRM_DISCARD',
      'COPY_FAILED',
      'COPY_SUCCEEDED',
      'FILE_UNREADABLE',
      'GUIDANCE',
      'NEW_STARTED',
      'PREVIEW_FAILED',
    ]);
  });

  it.each(constants)('%s is a sentence', (_name, message) => {
    expect(message).toMatch(/^[A-Z][^\n]{10,}[.?]$/);
  });

  it('confirm a copy as the contract words it', () => {
    expect(COPY_SUCCEEDED).toBe('Mermaid text copied.');
  });

  it('say what to do when copying fails', () => {
    expect(COPY_FAILED).toBe('Could not copy. Select the text and copy it manually.');
  });

  it('say what can still be done when the preview fails', () => {
    expect(PREVIEW_FAILED).toBe(
      'The preview could not be drawn. The Mermaid text is still correct and can be copied.',
    );
  });

  it('say what to do when a file cannot be read', () => {
    expect(FILE_UNREADABLE).toBe(
      'The file could not be read. Check that it still exists, then try opening it again.',
    );
  });

  // FR-048: an error says what happened and then what the user can do next.
  it.each([
    ['COPY_FAILED', COPY_FAILED],
    ['PREVIEW_FAILED', PREVIEW_FAILED],
    ['FILE_UNREADABLE', FILE_UNREADABLE],
  ])('%s says what happened and then what to do next', (_name, message) => {
    const sentences = message.split('. ');
    expect(sentences).toHaveLength(2);
    expect(sentences[0]).toMatch(/[Cc]ould not/);
    expect(sentences[1]).toMatch(/\b(copy|copied|try|select)\b/i);
  });

  it('ask before unsaved changes are discarded', () => {
    expect(CONFIRM_DISCARD).toBe(
      'This drawing has changes that have not been saved. Discard them and continue?',
    );
  });

  it('confirm a new drawing', () => {
    expect(NEW_STARTED).toBe('Started a new drawing.');
  });

  it('guide a newcomer on how to start', () => {
    expect(GUIDANCE).toBe(
      'Draw boxes, circles or diamonds on the canvas and join them with lines or arrows. ' +
        'When you stop drawing for a moment, your sketch becomes a Mermaid flowchart and its text appears here.',
    );
  });
});
