// User Story 1: draw a diagram and get Mermaid automatically (spec, acceptance scenarios 1 to 8).

import { expect, test } from '@playwright/test';
import {
  Sketchpad,
  arrow,
  box,
  diamond,
  ellipse,
  line,
  rectangle,
  rounded,
  scribble,
  side,
} from './support/draw';

const A = box(60, 60, 140, 80);
const B = box(340, 60, 140, 80);

test('a rectangle becomes a rectangular node after the pause', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await pad.draw(rectangle(A));
  // Until the pause has passed it is only a sketch.
  await pad.holds({ nodes: 0, sketch: 1 });

  await pad.holds({ nodes: 1, connections: 0, sketch: 0 });
  await pad.shows('flowchart TD', '    n1["Node 1"]');
  await expect(pad.status).toHaveText('Converted 1 shape.');
  await pad.previewReady();
  await expect(pad.preview.locator('svg')).toContainText('Node 1');
});

test('a line with an arrowhead between two nodes becomes a directed link', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await pad.draw(rectangle(A), rectangle(B));
  await pad.holds({ nodes: 2 });

  await pad.draw(arrow(side(A, 'right'), side(B, 'left')));
  await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
  await pad.shows('flowchart LR', '    n1["Node 1"]', '    n2["Node 2"]', '    n1 --> n2');
  await expect(pad.status).toHaveText('Converted 1 connection.');
});

test('a plain line between two nodes becomes an undirected link', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await pad.draw(rectangle(A), rectangle(B));
  await pad.holds({ nodes: 2 });

  await pad.draw(line(side(A, 'right'), side(B, 'left')));
  await pad.holds({ connections: 1, sketch: 0 });
  await pad.shows('flowchart LR', '    n1["Node 1"]', '    n2["Node 2"]', '    n1 --- n2');
});

test('nothing is converted while a stroke is in progress', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await pad.draw(rectangle(A));
  // The pen goes down again before the pause has passed, and stays down for much longer.
  const [second] = rectangle(B);
  await pad.beginStroke(second!);
  await pad.pausePasses();
  await pad.pausePasses();
  await pad.holds({ nodes: 0, sketch: 1 });
  await expect(pad.text).toHaveAttribute('data-empty', 'true');

  // Once it is lifted, the pause is counted from there and both shapes are converted.
  await pad.endStroke(second!);
  await pad.holds({ nodes: 2, sketch: 0 });
  await expect(pad.status).toHaveText('Converted 2 shapes.');
});

test('a rectangle finished after a pause is recognized from all its strokes', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  const sides = rectangle(A, 4);
  await pad.draw(sides.slice(0, 3));
  // The pause passes: three sides are not a shape, so they stay as they are.
  await pad.pausePasses();
  await pad.holds({ nodes: 0, sketch: 3 });

  await pad.draw(sides.slice(3));
  await pad.holds({ nodes: 1, sketch: 0 });
  await pad.shows('flowchart TD', '    n1["Node 1"]');
});

test('a scribble stays on the canvas and adds nothing to the Mermaid text', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await pad.draw(rectangle(A));
  await pad.holds({ nodes: 1 });
  const inkBefore = await pad.inkedPixels();

  await pad.draw(scribble({ x: 400, y: 300 }));
  await pad.pausePasses();
  await pad.holds({ nodes: 1, connections: 0, sketch: 1 });
  await pad.shows('flowchart TD', '    n1["Node 1"]');
  await expect(pad.status).toHaveText('Converted 1 shape.');
  expect(await pad.inkedPixels()).toBeGreaterThan(inkBefore);
});

test('Copy Mermaid puts the whole text on the clipboard and says so', async ({
  page,
  context,
  browserName,
}) => {
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  }
  const pad = await Sketchpad.open(page);
  await expect(pad.button('copy')).toBeDisabled();
  await pad.draw(rectangle(A), rectangle(B), arrow(side(A, 'right'), side(B, 'left')));
  await pad.holds({ nodes: 2, connections: 1 });

  await pad.button('copy').click();
  await expect(pad.status).toHaveText('Mermaid text copied.');
  // Only Chromium lets a test read the clipboard back.
  if (browserName === 'chromium') {
    // (Windows hands the text back with its own line endings.)
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.replaceAll('\r\n', '\n')).toBe(
      ['flowchart LR', '    n1["Node 1"]', '    n2["Node 2"]', '    n1 --> n2'].join('\n'),
    );
  }
});

test('each supported shape becomes a node of that shape', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await pad.draw(
    rectangle(box(60, 60, 140, 80)),
    rounded(box(340, 60, 140, 80)),
    diamond(box(60, 260, 140, 100)),
    ellipse(box(340, 260, 110, 110)),
  );
  await pad.holds({ nodes: 4, sketch: 0 });
  await pad.shows(
    'flowchart TD',
    '    n1["Node 1"]',
    '    n2("Node 2")',
    '    n3{"Node 3"}',
    '    n4(("Node 4"))',
  );
  await expect(pad.status).toHaveText('Converted 4 shapes.');
  await pad.previewReady();
});
