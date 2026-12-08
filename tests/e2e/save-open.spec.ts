// User Story 4: save a result and reopen it later (spec, acceptance scenarios 1 to 5).

import { readFile } from 'node:fs/promises';
import { expect, test, type Download, type Page } from '@playwright/test';
import { Sketchpad, arrow, box, middle, rectangle, scribble, side } from './support/draw';

const A = box(60, 60, 140, 80);
const B = box(340, 60, 140, 80);
const DIAGRAM = ['flowchart LR', '    n1["Start"]', '    n2["Node 2"]', '    n1 --> n2'];

/** Two boxes joined by an arrow, the first one labelled, and a scribble that stays a sketch. */
async function drawDiagram(pad: Sketchpad): Promise<void> {
  await pad.draw(rectangle(A), rectangle(B), arrow(side(A, 'right'), side(B, 'left')));
  await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
  await pad.label(middle(A), 'Start');
  await pad.draw(scribble({ x: 300, y: 320 }));
  await pad.holds({ sketch: 1 });
  await pad.shows(...DIAGRAM);
}

async function save(pad: Sketchpad): Promise<Download> {
  const [download] = await Promise.all([
    pad.page.waitForEvent('download'),
    pad.button('save').click(),
  ]);
  return download;
}

async function saveToText(pad: Sketchpad): Promise<string> {
  const download = await save(pad);
  return readFile(await download.path(), 'utf8');
}

/** Chooses a file in the picker that the Open button shows. */
async function openFile(pad: Sketchpad, name: string, content: string): Promise<void> {
  const [chooser] = await Promise.all([
    pad.page.waitForEvent('filechooser'),
    pad.button('open').click(),
  ]);
  await chooser.setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(content) });
}

/** Answers the next confirmation the page asks, and records what it asked. */
function answerNextDialog(page: Page, accept: boolean): { message: string | null } {
  const asked: { message: string | null } = { message: null };
  page.once('dialog', (dialog) => {
    asked.message = dialog.message();
    void (accept ? dialog.accept() : dialog.dismiss());
  });
  return asked;
}

test('saving produces a file with the strokes, the Mermaid text and what was converted', async ({
  page,
}) => {
  const pad = await Sketchpad.open(page);
  await drawDiagram(pad);
  await expect(pad.unsaved).toBeVisible();

  const download = await save(pad);
  expect(download.suggestedFilename()).toBe('drawing.dmd.json');
  await expect(pad.status).toHaveText('Saved as drawing.dmd.json.');
  await expect(pad.unsaved).toBeHidden();

  const file = JSON.parse(await readFile(await download.path(), 'utf8')) as {
    format: string;
    version: number;
    mermaid: string;
    document: {
      strokes: { id: string; points: unknown[] }[];
      nodes: { id: string; label: string | null; strokeIds: string[] }[];
      connections: { from: string; to: string; strokeIds: string[] }[];
    };
    history: { undo: unknown[] };
  };
  expect(file.format).toBe('drawing-mermaid');
  expect(file.version).toBe(1);
  expect(file.mermaid).toBe(DIAGRAM.join('\n'));
  // Every stroke is there, converted or not, and each element names the strokes it came from.
  expect(file.document.strokes.map((stroke) => stroke.id)).toEqual(['s1', 's2', 's3', 's4']);
  for (const stroke of file.document.strokes) {
    expect(stroke.points.length).toBeGreaterThan(1);
  }
  expect(file.document.nodes.map((node) => [node.id, node.label, node.strokeIds])).toEqual([
    ['n1', 'Start', ['s1']],
    ['n2', null, ['s2']],
  ]);
  expect(file.document.connections.map((link) => [link.from, link.to, link.strokeIds])).toEqual([
    ['n1', 'n2', ['s3']],
  ]);
  expect(file.history.undo.length).toBeGreaterThan(0);
});

test('a saved file reopens as the same drawing, with undo carrying on from it', async ({
  page,
}) => {
  const pad = await Sketchpad.open(page);
  await drawDiagram(pad);
  const picture = await pad.picture();
  const saved = await saveToText(pad);

  // Start afresh, then open the file.
  await pad.button('new').click();
  await pad.holds({ nodes: 0, connections: 0, sketch: 0 });
  await expect(pad.status).toHaveText('Started a new drawing.');
  await expect(pad.text).toHaveAttribute('data-empty', 'true');

  await openFile(pad, 'my-flow.dmd.json', saved);
  await pad.holds({ nodes: 2, connections: 1, sketch: 1 });
  await pad.shows(...DIAGRAM);
  await expect(pad.status).toHaveText('Opened my-flow.dmd.json.');
  await expect(pad.unsaved).toBeHidden();
  expect(await pad.picture()).toBe(picture);
  await pad.previewReady();
  await expect(pad.preview.locator('svg')).toContainText('Start');

  // Undo behaves as it would have when the file was saved: the scribble, then the label,
  // then the conversion, whose strokes come back.
  await pad.button('undo').click();
  await pad.holds({ sketch: 0 });
  await pad.button('undo').click();
  await expect(pad.text).toContainText('n1["Node 1"]');
  await pad.button('undo').click();
  await pad.holds({ nodes: 0, connections: 0, sketch: 3 });
  await expect(pad.status).toHaveText(
    'Undid the conversion. Your strokes are back and will stay as you drew them.',
  );
  // And saving the reopened drawing again gives the same file as before, once redone.
  for (let step = 0; step < 3; step++) {
    await pad.button('redo').click();
  }
  await pad.shows(...DIAGRAM);
  expect(JSON.parse(await saveToText(pad))).toEqual(JSON.parse(saved));
});

test('starting a new drawing with unsaved changes asks first, and can be cancelled', async ({
  page,
}) => {
  const pad = await Sketchpad.open(page);
  await pad.draw(rectangle(A));
  await pad.holds({ nodes: 1 });
  await expect(pad.unsaved).toBeVisible();

  const refused = answerNextDialog(page, false);
  await pad.button('new').click();
  await expect.poll(() => refused.message).toContain('have not been saved');
  await pad.holds({ nodes: 1 });
  await expect(pad.unsaved).toBeVisible();

  const agreed = answerNextDialog(page, true);
  await pad.button('new').click();
  await expect.poll(() => agreed.message).toContain('have not been saved');
  await pad.holds({ nodes: 0 });
  await expect(pad.unsaved).toBeHidden();
});

test('opening a file with unsaved changes asks first, and can be cancelled', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  const empty = await saveToText(pad);
  await pad.draw(rectangle(A));
  await pad.holds({ nodes: 1 });

  // Refused: no file picker is shown and the drawing stays.
  let pickers = 0;
  page.on('filechooser', () => {
    pickers++;
  });
  const refused = answerNextDialog(page, false);
  await pad.button('open').click();
  await expect.poll(() => refused.message).toContain('have not been saved');
  await pad.holds({ nodes: 1 });
  expect(pickers).toBe(0);

  // Agreed: the picker is shown and the file replaces the drawing.
  answerNextDialog(page, true);
  await openFile(pad, 'empty.dmd.json', empty);
  await pad.holds({ nodes: 0, sketch: 0 });
  await expect(pad.status).toHaveText('Opened empty.dmd.json.');
});

test('leaving the page with unsaved changes makes the browser ask', async ({
  page,
  browserName,
}) => {
  // Only Chromium shows the leave-page question to an automated page that can answer it.
  test.skip(browserName !== 'chromium', 'the leave-page question is checked in Chromium');
  const pad = await Sketchpad.open(page);
  await pad.draw(rectangle(A));
  await pad.holds({ nodes: 1 });

  const asked = new Promise<string>((resolve) => {
    page.once('dialog', (dialog) => {
      resolve(dialog.type());
      void dialog.dismiss();
    });
  });
  await page.close({ runBeforeUnload: true });
  expect(await asked).toBe('beforeunload');
  // The user stayed, and the drawing is still there.
  await pad.holds({ nodes: 1 });
});

test('leaving the page after saving asks nothing', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await pad.draw(rectangle(A));
  await pad.holds({ nodes: 1 });
  await save(pad);
  await expect(pad.unsaved).toBeHidden();

  let dialogs = 0;
  page.on('dialog', () => {
    dialogs++;
  });
  await page.reload();
  await pad.holds({ nodes: 0 });
  expect(dialogs).toBe(0);
});

test.describe('a file that cannot be opened', () => {
  const refusals: readonly (readonly [string, (saved: string) => string, string])[] = [
    [
      'damaged',
      (saved) => saved.slice(0, saved.length / 2),
      'This file is not a drawing-mermaid result, or it is damaged. Choose a file that was saved from this app.',
    ],
    [
      'not a drawing-mermaid result',
      () => JSON.stringify({ name: 'something else', items: [1, 2, 3] }),
      'This file is not a drawing-mermaid result. Choose a file that was saved from this app.',
    ],
    [
      'made by a newer version',
      (saved) => JSON.stringify({ ...(JSON.parse(saved) as object), version: 2 }),
      'This file was made by a newer version of drawing-mermaid. Update the app to open it.',
    ],
    [
      'changed so that it no longer holds together',
      (saved) => {
        const file = JSON.parse(saved) as { document: { nodes: { strokeIds: string[] }[] } };
        file.document.nodes[0]!.strokeIds = ['s99'];
        return JSON.stringify(file);
      },
      'This file is damaged and cannot be opened. Your current drawing has not been changed.',
    ],
  ];

  for (const [name, spoil, message] of refusals) {
    test(`is refused with the reason when it is ${name}`, async ({ page }) => {
      const pad = await Sketchpad.open(page);
      await drawDiagram(pad);
      const saved = await saveToText(pad);
      const picture = await pad.picture();

      await openFile(pad, 'broken.dmd.json', spoil(saved));
      await expect(pad.status).toHaveText(message);
      await expect(pad.status).toHaveAttribute('data-kind', 'error');
      // The current drawing is untouched.
      await pad.holds({ nodes: 2, connections: 1, sketch: 1 });
      await pad.shows(...DIAGRAM);
      expect(await pad.picture()).toBe(picture);
      await expect(pad.button('undo')).toBeEnabled();
    });
  }
});
