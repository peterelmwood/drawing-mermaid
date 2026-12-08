// Things that must not go wrong (T068): resizing the window loses nothing, a first-time user
// gets to Mermaid text with the default settings (SC-001), and every message says in plain
// language what happened and what to do next (FR-048; contracts/ui-contract.md, Messages).

import { expect, test, type Locator } from '@playwright/test';
import { Sketchpad, arrow, box, middle, rectangle, scribble, side } from './support/draw';

const A = box(40, 40, 120, 70);
const B = box(240, 40, 120, 70);
const DIAGRAM = ['flowchart LR', '    n1["Node 1"]', '    n2["Node 2"]', '    n1 --> n2'];

async function drawDiagram(pad: Sketchpad): Promise<void> {
  await pad.draw(rectangle(A), rectangle(B), arrow(side(A, 'right'), side(B, 'left')));
  await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
  await pad.shows(...DIAGRAM);
}

/** Checks that a message is something a person can read and act on. */
async function expectPlainLanguage(status: Locator): Promise<void> {
  const message = (await status.textContent()) ?? '';
  expect(message).toMatch(/^[A-Z].*\.$/);
  expect(message).not.toMatch(/error:|exception|undefined|null|NaN|\bat \w+\.|[{}[\]<>]/i);
}

test('resizing the window keeps every stroke and element', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await drawDiagram(pad);
  await pad.draw(scribble({ x: 200, y: 200 }));
  await pad.holds({ sketch: 1 });
  const inked = await pad.inkedPixels();
  expect(inked).toBeGreaterThan(0);

  for (const size of [
    { width: 900, height: 560 },
    // Narrow enough that the output moves below the canvas.
    { width: 640, height: 900 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(size);
    await pad.holds({ nodes: 2, connections: 1, sketch: 1 });
    await pad.shows(...DIAGRAM);
    // The drawing is still on the canvas, at the size it was drawn.
    await expect.poll(() => pad.inkedPixels()).toBe(inked);
  }

  // Positions still mean the same after resizing: a double-click finds the node, and a new
  // shape lands where it is drawn.
  await page.setViewportSize({ width: 900, height: 560 });
  await pad.label(middle(A), 'Kept');
  await expect(pad.text).toContainText('n1["Kept"]');
  await pad.draw(rectangle(box(40, 300, 120, 70)));
  await pad.holds({ nodes: 3 });
  await pad.button('undo').click();
  await pad.button('undo').click();
  await pad.button('undo').click();
  await pad.shows(...DIAGRAM);
});

test('a first-time user gets from an empty page to copied Mermaid text with the default settings', async ({
  page,
  context,
  browserName,
}) => {
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  }
  const started = Date.now();
  const pad = await Sketchpad.open(page, { pauseSeconds: null });
  // The page says what to do before anything is drawn.
  await expect(pad.text).toContainText('Draw boxes, circles or diamonds');
  await expect(pad.text).toContainText('When you stop drawing for a moment');

  await pad.draw(rectangle(A), rectangle(B), arrow(side(A, 'right'), side(B, 'left')));
  await pad.shows(...DIAGRAM);
  await expect(pad.status).toHaveText('Converted 2 shapes and 1 connection.');
  await pad.previewReady();
  await pad.button('copy').click();
  await expect(pad.status).toHaveText('Mermaid text copied.');
  // SC-001 allows a newcomer two minutes; the app itself must not be what takes the time.
  expect(Date.now() - started).toBeLessThan(20_000);
});

test.describe('messages', () => {
  test('confirmations say what happened', async ({ page }) => {
    const pad = await Sketchpad.open(page);
    await drawDiagram(pad);
    await expect(pad.status).toHaveText('Converted 2 shapes and 1 connection.');
    await expectPlainLanguage(pad.status);
    await pad.button('undo').click();
    await expect(pad.status).toHaveText(
      'Undid the conversion. Your strokes are back and will stay as you drew them.',
    );
    await expectPlainLanguage(pad.status);
    await pad.button('redo').click();
    await expect(pad.status).toHaveText('Redid the conversion.');
    await expectPlainLanguage(pad.status);
    await expect(pad.status).toHaveAttribute('data-kind', 'info');
    await expect(pad.status).toHaveAttribute('aria-live', 'polite');
  });

  test('a pause outside the range says which values are allowed', async ({ page }) => {
    const pad = await Sketchpad.open(page);
    await pad.setPause('99');
    await expect(pad.status).toHaveText('Enter a value from 0.5 to 10 seconds.');
    await expect(pad.status).toHaveAttribute('data-kind', 'error');
    await expectPlainLanguage(pad.status);
  });

  test('a file that is refused says why and what to choose instead', async ({ page }) => {
    const pad = await Sketchpad.open(page);
    await page.getByTestId('open-file').setInputFiles({
      name: 'holiday.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"photos": 12}'),
    });
    await expect(pad.status).toHaveText(
      'This file is not a drawing-mermaid result. Choose a file that was saved from this app.',
    );
    await expect(pad.status).toHaveAttribute('data-kind', 'error');
    await expectPlainLanguage(pad.status);
  });

  test('a copy that fails says how to copy by hand', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.reject(new Error('not allowed')) },
        configurable: true,
      });
    });
    const pad = await Sketchpad.open(page);
    await drawDiagram(pad);
    await pad.button('copy').click();
    await expect(pad.status).toHaveText('Could not copy. Select the text and copy it manually.');
    await expect(pad.status).toHaveAttribute('data-kind', 'error');
    await expectPlainLanguage(pad.status);
    // The text can indeed be selected: it is on the page as plain text.
    await pad.shows(...DIAGRAM);
  });

  test('a preview that cannot be drawn says the text is still good, and it is', async ({
    page,
  }) => {
    // Only what the page itself names is let through; the preview's renderer, which is
    // fetched later, is not.
    const html = await (await page.request.get('/')).text();
    const named = new Set([...html.matchAll(/\/assets\/[^"']+\.js/g)].map((match) => match[0]));
    expect(named.size).toBeGreaterThan(0);
    await page.route('**/assets/*.js', (route) => {
      const path = new URL(route.request().url()).pathname;
      return named.has(path) ? route.continue() : route.abort();
    });

    const pad = await Sketchpad.open(page);
    await drawDiagram(pad);
    await expect(pad.preview).toHaveAttribute('data-state', 'error');
    await expect(pad.status).toHaveText(
      'The preview could not be drawn. The Mermaid text is still correct and can be copied.',
    );
    await expect(pad.status).toHaveAttribute('data-kind', 'error');
    await expectPlainLanguage(pad.status);
    await pad.shows(...DIAGRAM);
    await expect(pad.button('copy')).toBeEnabled();
    // Drawing carries on working without the preview.
    await pad.draw(rectangle(box(40, 300, 120, 70)));
    await pad.holds({ nodes: 3 });
  });
});
