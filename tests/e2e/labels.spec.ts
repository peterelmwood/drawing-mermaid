// User Story 3: name nodes and connections by typing (spec, acceptance scenarios 1 to 6).

import { expect, test } from '@playwright/test';
import { Sketchpad, arrow, box, middle, rectangle, side } from './support/draw';

const A = box(60, 60, 140, 80);
const B = box(340, 60, 140, 80);
const LINK = { x: 270, y: 100 };

async function drawDiagram(pad: Sketchpad): Promise<void> {
  await pad.draw(rectangle(A), rectangle(B), arrow(side(A, 'right'), side(B, 'left')));
  await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
}

test('new nodes show placeholder names that are unique', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await drawDiagram(pad);
  await pad.shows('flowchart LR', '    n1["Node 1"]', '    n2["Node 2"]', '    n1 --> n2');
  await pad.previewReady();
  await expect(pad.preview.locator('svg')).toContainText('Node 1');
  await expect(pad.preview.locator('svg')).toContainText('Node 2');
});

test('a node gets the label that is typed after a double-click', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await drawDiagram(pad);
  const before = await pad.picture();

  await pad.doubleClick(middle(A));
  // The field opens empty for a placeholder, ready to type in.
  await expect(pad.labelEditor).toBeFocused();
  await expect(pad.labelEditor).toHaveValue('');
  await expect(pad.labelEditor).toHaveAttribute('maxlength', '100');
  await pad.labelEditor.fill('Check the order');
  await pad.labelEditor.press('Enter');

  await expect(pad.labelEditor).toHaveCount(0);
  await pad.shows('flowchart LR', '    n1["Check the order"]', '    n2["Node 2"]', '    n1 --> n2');
  // The canvas shows the new label too.
  expect(await pad.picture()).not.toBe(before);
  await pad.previewReady();
  await expect(pad.preview.locator('svg')).toContainText('Check the order');

  // Opening it again shows the label it has now.
  await pad.doubleClick(middle(A));
  await expect(pad.labelEditor).toHaveValue('Check the order');
});

test('a connection gets the label that is typed after a double-click', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await drawDiagram(pad);
  await pad.label(LINK, 'if paid');
  await pad.shows(
    'flowchart LR',
    '    n1["Node 1"]',
    '    n2["Node 2"]',
    '    n1 -->|"if paid"| n2',
  );
  await pad.previewReady();
  await expect(pad.preview.locator('svg')).toContainText('if paid');
});

test('cancelling keeps the label as it was', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await drawDiagram(pad);
  await pad.label(middle(A), 'Start');

  await pad.doubleClick(middle(A));
  await pad.labelEditor.fill('Something else');
  await pad.labelEditor.press('Escape');
  await expect(pad.labelEditor).toHaveCount(0);
  await pad.shows('flowchart LR', '    n1["Start"]', '    n2["Node 2"]', '    n1 --> n2');
});

test('a label with quotes and brackets is shown as it was typed', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await drawDiagram(pad);
  const typed = 'Say "hi" [now] {x} (y) <b>|a|</b> & #1; 100%';
  await pad.label(middle(A), typed);

  // The Mermaid text escapes what would otherwise end the label or become markup ...
  await expect(pad.text).toContainText('n1["Say #34;hi#34; #91;now#93;');
  await expect(pad.text).not.toContainText('<b>');
  // ... and the preview, drawn from that text by Mermaid itself, shows the label as typed.
  await pad.previewReady();
  await expect(pad.preview.locator('svg')).toContainText(typed);
  await expect(pad.preview.locator('svg b')).toHaveCount(0);
  await expect(pad.status).not.toHaveAttribute('data-kind', 'error');

  await pad.doubleClick(middle(A));
  await expect(pad.labelEditor).toHaveValue(typed);
});

test('undo returns the previous label', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await drawDiagram(pad);
  await pad.label(middle(A), 'First');
  await pad.label(middle(A), 'Second');
  await expect(pad.text).toContainText('n1["Second"]');

  await pad.button('undo').click();
  await expect(pad.text).toContainText('n1["First"]');
  await expect(pad.status).toHaveText('Undid the label change.');
  await pad.button('undo').click();
  await expect(pad.text).toContainText('n1["Node 1"]');
  await pad.button('redo').click();
  await expect(pad.text).toContainText('n1["First"]');
});

test('a double-click on empty canvas opens nothing', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await drawDiagram(pad);
  await pad.doubleClick({ x: 300, y: 400 });
  await expect(pad.labelEditor).toHaveCount(0);
  await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
});
