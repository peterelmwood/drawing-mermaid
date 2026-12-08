// Every command other than drawing can be completed from the keyboard alone (FR-047, SC-008;
// contracts/ui-contract.md, Commands). No pointer is used anywhere in this file.

import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { serialize } from '../../src/core/persistence';
import { convertedDiagram } from '../support/large-drawing';
import { Sketchpad } from './support/draw';

/** A saved drawing of two nodes and the connection between them. */
const SAVED = serialize(convertedDiagram(2, 1));

const focused = (page: Page): Promise<string | null> =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.testid ?? null);

/**
 * Puts the place that Tab starts from at the top of the page, as it is when the page has just
 * been opened. (Browsers differ in where Tab goes after the last control; none of that is the
 * app's doing, so the specs do not depend on it.)
 */
async function startAtTop(page: Page): Promise<void> {
  await page.evaluate(() => {
    const heading = document.querySelector('h1')!;
    heading.tabIndex = -1;
    heading.focus();
    heading.removeAttribute('tabindex');
  });
}

/** Presses Tab, from the top of the page, until the control with the test id has the focus. */
async function tabTo(page: Page, testId: string): Promise<void> {
  await startAtTop(page);
  for (let presses = 0; presses < 12; presses++) {
    await page.keyboard.press('Tab');
    if ((await focused(page)) === testId) {
      return;
    }
  }
  throw new Error(`Tab never reached "${testId}"`);
}

/** The controls that Tab stops at, in order, starting from the top of the page. */
async function tabStops(page: Page): Promise<string[]> {
  await startAtTop(page);
  const stops: string[] = [];
  for (let presses = 0; presses < 12; presses++) {
    await page.keyboard.press('Tab');
    const stop = await focused(page);
    if (stop === null || stops.includes(stop)) {
      break;
    }
    stops.push(stop);
  }
  return stops;
}

async function openWithKeyboard(page: Page): Promise<void> {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.keyboard.press('Control+o'),
  ]);
  await chooser.setFiles({
    name: 'flow.dmd.json',
    mimeType: 'application/json',
    buffer: Buffer.from(SAVED),
  });
}

test('open, undo, redo, copy, save, the pause and a new drawing all work without a pointer', async ({
  page,
  context,
  browserName,
}) => {
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  }
  const pad = await Sketchpad.open(page, { pauseSeconds: null });

  // Open, with Ctrl+O.
  await openWithKeyboard(page);
  await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
  await expect(pad.status).toHaveText('Opened flow.dmd.json.');

  // Undo with Ctrl+Z; redo with Ctrl+Y and with Ctrl+Shift+Z.
  await page.keyboard.press('Control+z');
  await pad.holds({ nodes: 0, connections: 0, sketch: 3 });
  await expect(pad.status).toContainText('Undid the conversion.');
  await page.keyboard.press('Control+y');
  await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
  await page.keyboard.press('Control+z');
  await pad.holds({ nodes: 0 });
  await page.keyboard.press('Control+Shift+z');
  await pad.holds({ nodes: 2, connections: 1, sketch: 0 });

  // Copy Mermaid: focus the button and activate it.
  await tabTo(page, 'copy');
  await page.keyboard.press('Enter');
  await expect(pad.status).toHaveText('Mermaid text copied.');

  // The pause: focus the field and type.
  await tabTo(page, 'pause-seconds');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('0.7');
  await page.keyboard.press('Tab');
  await expect(pad.status).toHaveText(
    'Your sketch is now converted 0.7 seconds after you stop drawing.',
  );
  await expect(pad.pause).toHaveValue('0.7');

  // Save, with Ctrl+S.
  await page.keyboard.press('Control+z');
  await expect(pad.unsaved).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('Control+s'),
  ]);
  expect(download.suggestedFilename()).toBe('drawing.dmd.json');
  await expect(pad.unsaved).toBeHidden();
  const saved = JSON.parse(await readFile(await download.path(), 'utf8')) as {
    history: { redo: unknown[] };
  };
  expect(saved.history.redo).toHaveLength(1);

  // New drawing: focus the button and activate it.
  await tabTo(page, 'new');
  await page.keyboard.press('Space');
  await pad.holds({ nodes: 0, connections: 0, sketch: 0 });
  await expect(pad.status).toHaveText('Started a new drawing.');
});

test('Tab reaches every control that is available, in the order they are shown', async ({
  page,
}) => {
  const pad = await Sketchpad.open(page, { pauseSeconds: null });
  // On a fresh page there is nothing to undo, redo or copy, and Tab passes those by.
  expect(await tabStops(page)).toEqual(['new', 'open', 'save', 'pause-seconds', 'mermaid-text']);

  await openWithKeyboard(page);
  await pad.holds({ nodes: 2 });
  expect(await tabStops(page)).toEqual([
    'undo',
    'new',
    'open',
    'save',
    'copy',
    'pause-seconds',
    'mermaid-text',
  ]);

  await page.keyboard.press('Control+z');
  await pad.holds({ nodes: 0 });
  expect(await tabStops(page)).toEqual([
    'undo',
    'redo',
    'new',
    'open',
    'save',
    'pause-seconds',
    'mermaid-text',
  ]);
});

test('shortcuts leave the keyboard to a label while it is being typed', async ({ page }) => {
  const pad = await Sketchpad.open(page, { pauseSeconds: null });
  await openWithKeyboard(page);
  await pad.holds({ nodes: 2 });

  // The one pointer action here: a label editor can only be opened on the canvas.
  const first = convertedDiagram(2, 1).document.nodes[0]!.bounds;
  await pad.doubleClick({ x: first.x + first.width / 2, y: first.y + first.height / 2 });
  await expect(pad.labelEditor).toBeFocused();
  await page.keyboard.type('Begin');
  await page.keyboard.press('Control+z');
  // Ctrl+Z undid typing in the field, not the drawing.
  await pad.holds({ nodes: 2, connections: 1 });
  await pad.labelEditor.fill('Begin');
  await page.keyboard.press('Enter');
  await expect(pad.text).toContainText('n1["Begin"]');
});
