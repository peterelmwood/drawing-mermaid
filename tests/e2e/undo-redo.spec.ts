// User Story 2: correct a conversion with undo and redo (spec, acceptance scenarios 1 to 7).

import { expect, test } from '@playwright/test';
import { Sketchpad, arrow, box, rectangle, scribble, side } from './support/draw';

const A = box(60, 60, 140, 80);
const B = box(340, 60, 140, 80);
const DIAGRAM = ['flowchart LR', '    n1["Node 1"]', '    n2["Node 2"]', '    n1 --> n2'];

/** Draws two boxes and an arrow, which one pause converts together. */
async function drawDiagram(pad: Sketchpad): Promise<void> {
  await pad.draw(rectangle(A), rectangle(B), arrow(side(A, 'right'), side(B, 'left')));
  await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
  await pad.shows(...DIAGRAM);
}

test('undo and redo are unavailable before anything is done', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await expect(pad.button('undo')).toBeDisabled();
  await expect(pad.button('redo')).toBeDisabled();
});

test('undo gives back every stroke of a conversion and removes its elements together', async ({
  page,
}) => {
  const pad = await Sketchpad.open(page);
  await drawDiagram(pad);
  await expect(pad.status).toHaveText('Converted 2 shapes and 1 connection.');
  const tidy = await pad.inkedPixels();

  // One undo takes back all three elements of the conversion.
  await pad.button('undo').click();
  await pad.holds({ nodes: 0, connections: 0, sketch: 3 });
  await expect(pad.text).toHaveAttribute('data-empty', 'true');
  await expect(pad.preview).toHaveAttribute('data-state', 'empty');
  await expect(pad.status).toHaveText(
    'Undid the conversion. Your strokes are back and will stay as you drew them.',
  );
  // The strokes are on the canvas again: ink where the tidy shapes were.
  expect(await pad.inkedPixels()).not.toBe(tidy);
  expect(await pad.inkedPixels()).toBeGreaterThan(0);
  await expect(pad.button('redo')).toBeEnabled();
});

test('redo brings the same elements back with the same Mermaid text', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await drawDiagram(pad);
  await pad.label({ x: 130, y: 100 }, 'Start');
  const labelled = ['flowchart LR', '    n1["Start"]', '    n2["Node 2"]', '    n1 --> n2'];
  await pad.shows(...labelled);
  const tidy = await pad.inkedPixels();

  await pad.button('undo').click();
  await pad.shows(...DIAGRAM);
  await pad.button('undo').click();
  await pad.holds({ nodes: 0, sketch: 3 });

  await pad.button('redo').click();
  await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
  await pad.shows(...DIAGRAM);
  await pad.button('redo').click();
  await pad.shows(...labelled);
  expect(await pad.inkedPixels()).toBe(tidy);
  await expect(pad.button('redo')).toBeDisabled();
});

test('strokes returned to the sketch are not converted again', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await pad.draw(rectangle(A));
  await pad.holds({ nodes: 1 });
  await pad.button('undo').click();
  await pad.holds({ nodes: 0, sketch: 1 });

  // The user keeps drawing; later pauses convert the new shape only.
  await pad.draw(rectangle(B));
  await pad.holds({ nodes: 1, sketch: 1 });
  await pad.shows('flowchart TD', '    n1["Node 1"]');
  await pad.pausePasses();
  await pad.holds({ nodes: 1, sketch: 1 });
});

test('undo removes a stroke that was not converted, and redo returns it', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await pad.draw(scribble({ x: 300, y: 200 }));
  await pad.holds({ sketch: 1 });
  const ink = await pad.inkedPixels();
  expect(ink).toBeGreaterThan(0);

  await pad.button('undo').click();
  await pad.holds({ sketch: 0 });
  await expect(pad.status).toHaveText('Undid the stroke.');
  expect(await pad.inkedPixels()).toBe(0);
  await expect(pad.button('undo')).toBeDisabled();

  await pad.button('redo').click();
  await pad.holds({ sketch: 1 });
  expect(await pad.inkedPixels()).toBe(ink);
});

test('a new change means the undone changes can no longer be redone', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await pad.draw(rectangle(A));
  await pad.holds({ nodes: 1 });
  await pad.button('undo').click();
  await expect(pad.button('redo')).toBeEnabled();

  await pad.draw(scribble({ x: 400, y: 300 }));
  await pad.holds({ sketch: 2 });
  await expect(pad.button('redo')).toBeDisabled();
});
