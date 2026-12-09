// Feature 002: the recognition gaps of the first version, closed
// (specs/002-recognition-gaps/spec.md, User Stories 1 to 4).

import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import {
  Sketchpad,
  arrow,
  arrowhead,
  box,
  hexagon,
  line,
  middle,
  polygon,
  rectangle,
  side,
} from './support/draw';

const A = box(60, 60, 140, 80);
const B = box(340, 60, 140, 80);
const C = box(60, 300, 140, 80);
const NODES = ['flowchart LR', '    n1["Node 1"]', '    n2["Node 2"]'];
const UNDONE = 'Undid the conversion. Your strokes are back and will stay as you drew them.';

/** Chooses a file in the picker that the Open button shows. */
async function openFile(pad: Sketchpad, name: string, content: string): Promise<void> {
  const [chooser] = await Promise.all([
    pad.page.waitForEvent('filechooser'),
    pad.button('open').click(),
  ]);
  await chooser.setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(content) });
}

test.describe('an arrowhead drawn on a line that was already converted (User Story 1)', () => {
  /** Two boxes and a plain line between them, converted by one pause. */
  async function drawLinkedBoxes(pad: Sketchpad): Promise<void> {
    await pad.draw(rectangle(A), rectangle(B), line(side(A, 'right'), side(B, 'left')));
    await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
    await pad.shows(...NODES, '    n1 --- n2');
  }

  /** The arrowhead at the second box, drawn after the line was converted. */
  const lateHead = () => arrowhead(side(B, 'left'), side(A, 'right'));

  test('makes that connection an arrow, and undo and redo treat it as one step', async ({
    page,
  }) => {
    const pad = await Sketchpad.open(page);
    await drawLinkedBoxes(pad);
    const plain = await pad.picture();

    // Acceptance scenario 1: the connection that is there gets its direction.
    await pad.draw(lateHead());
    await pad.shows(...NODES, '    n1 --> n2');
    await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
    await expect(pad.status).toHaveText('Updated 1 connection.');
    const directed = await pad.picture();
    expect(directed).not.toBe(plain);

    // Scenario 5: one undo gives back the plain line and the arrowhead as it was drawn.
    await pad.button('undo').click();
    await pad.shows(...NODES, '    n1 --- n2');
    await pad.holds({ nodes: 2, connections: 1, sketch: 1 });
    await expect(pad.status).toHaveText(UNDONE);
    const withInk = await pad.picture();
    expect(withInk).not.toBe(plain);
    expect(withInk).not.toBe(directed);

    // Scenario 6: the arrowhead stays as it was drawn, however long the pen rests.
    await pad.pausePasses();
    await pad.shows(...NODES, '    n1 --- n2');
    await pad.holds({ connections: 1, sketch: 1 });

    // Scenario 7: redo brings the arrow back exactly.
    await pad.button('redo').click();
    await pad.shows(...NODES, '    n1 --> n2');
    await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
    await expect(pad.status).toHaveText('Redid the conversion.');
    expect(await pad.picture()).toBe(directed);
  });

  test('stays as it was drawn after an undo, also when something else converts later', async ({
    page,
  }) => {
    const pad = await Sketchpad.open(page);
    await drawLinkedBoxes(pad);
    await pad.draw(lateHead());
    await pad.shows(...NODES, '    n1 --> n2');
    await pad.button('undo').click();
    await pad.holds({ connections: 1, sketch: 1 });

    // Scenario 6: a later conversion converts the new shape and leaves the arrowhead alone.
    await pad.draw(rectangle(C));
    await pad.holds({ nodes: 3, connections: 1, sketch: 1 });
    await pad.shows(...NODES, '    n3["Node 3"]', '    n1 --- n2');
    await expect(pad.status).toHaveText('Converted 1 shape.');
  });

  test('is kept by a saved file, with the step that undoes it (scenario 8)', async ({ page }) => {
    const pad = await Sketchpad.open(page);
    await drawLinkedBoxes(pad);
    await pad.draw(lateHead());
    await pad.shows(...NODES, '    n1 --> n2');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      pad.button('save').click(),
    ]);
    const saved = await readFile(await download.path(), 'utf8');
    const file = JSON.parse(saved) as {
      version: number;
      document: {
        connections: { id: string; direction: string; strokeIds: string[] }[];
        conversions: { id: string; strokeIds: string[]; amendedConnectionIds: string[] }[];
      };
    };
    expect(file.version).toBe(2);
    expect(file.document.connections).toMatchObject([
      { id: 'e1', direction: 'directed', strokeIds: ['s3', 's4'] },
    ]);
    expect(file.document.conversions.at(-1)).toMatchObject({
      strokeIds: ['s4'],
      amendedConnectionIds: ['e1'],
    });

    await pad.button('new').click();
    await pad.holds({ nodes: 0, connections: 0, sketch: 0 });
    await openFile(pad, 'arrow.dmd.json', saved);
    await pad.shows(...NODES, '    n1 --> n2');
    await pad.holds({ nodes: 2, connections: 1, sketch: 0 });

    // Undo carries on from the file: the arrowhead comes off again.
    await pad.button('undo').click();
    await pad.shows(...NODES, '    n1 --- n2');
    await pad.holds({ nodes: 2, connections: 1, sketch: 1 });
    await expect(pad.status).toHaveText(UNDONE);
    await pad.button('redo').click();
    await pad.shows(...NODES, '    n1 --> n2');
  });
});

test.describe('a hexagon, and polygons that are no node shape (User Story 2)', () => {
  const HEXAGON = box(60, 60, 160, 80);

  test('a drawn hexagon becomes a hexagon node, with label, undo and redo', async ({ page }) => {
    const pad = await Sketchpad.open(page);

    // Acceptance scenario 1: the hexagon is a node, written with double braces.
    await pad.draw(hexagon(HEXAGON));
    await pad.shows('flowchart TD', '    n1{{"Node 1"}}');
    await pad.holds({ nodes: 1, connections: 0, sketch: 0 });
    await expect(pad.status).toHaveText('Converted 1 shape.');
    await pad.previewReady();
    const drawn = pad.preview.locator('svg .node');
    await expect(drawn).toHaveCount(1);
    await expect(drawn).toContainText('Node 1');
    // Six corners in the preview: Mermaid draws the hexagon as a polygon.
    const corners = await drawn.locator('polygon').first().getAttribute('points');
    expect(corners?.trim().split(' ')).toHaveLength(6);

    // It takes a label like any other node.
    await pad.label(middle(HEXAGON), 'Prepare');
    await pad.shows('flowchart TD', '    n1{{"Prepare"}}');

    // Undo steps back through the label and the hexagon itself; redo brings both back.
    await pad.button('undo').click();
    await pad.shows('flowchart TD', '    n1{{"Node 1"}}');
    await pad.button('undo').click();
    await pad.holds({ nodes: 0, connections: 0, sketch: 1 });
    await expect(pad.status).toHaveText(UNDONE);
    await pad.button('redo').click();
    await pad.shows('flowchart TD', '    n1{{"Node 1"}}');
    await pad.holds({ nodes: 1, connections: 0, sketch: 0 });
    await pad.button('redo').click();
    await pad.shows('flowchart TD', '    n1{{"Prepare"}}');

    // Scenario 3: an arrow attaches to it as to any other node.
    await pad.draw(rectangle(B), arrow(side(HEXAGON, 'right'), side(B, 'left')));
    await pad.shows('flowchart LR', '    n1{{"Prepare"}}', '    n2["Node 2"]', '    n1 --> n2');
    await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
  });

  test('a hexagon drawn in three strokes is one node (scenario 2)', async ({ page }) => {
    const pad = await Sketchpad.open(page);
    await pad.draw(hexagon(HEXAGON, 3));
    await pad.shows('flowchart TD', '    n1{{"Node 1"}}');
    await pad.holds({ nodes: 1, connections: 0, sketch: 0 });
  });

  test('an octagon stays as it was drawn and is no circle (scenario 4)', async ({ page }) => {
    const pad = await Sketchpad.open(page);
    await pad.draw(rectangle(A));
    await pad.shows('flowchart TD', '    n1["Node 1"]');
    const before = await pad.inkedPixels();

    await pad.draw(polygon(8, { x: 410, y: 320 }, 60));
    await pad.pausePasses();
    await pad.shows('flowchart TD', '    n1["Node 1"]');
    await pad.holds({ nodes: 1, connections: 0, sketch: 1 });
    // Its ink is still on the canvas.
    expect(await pad.inkedPixels()).toBeGreaterThan(before);

    // A pentagon beside it fares the same, and both stay through a later conversion.
    await pad.draw(polygon(5, { x: 130, y: 330 }, 55), rectangle(B));
    await pad.shows('flowchart TD', '    n1["Node 1"]', '    n2["Node 2"]');
    await pad.holds({ nodes: 2, connections: 0, sketch: 2 });
  });

  test('a hexagon is kept by a saved file (scenarios 6 and 7)', async ({ page }) => {
    const pad = await Sketchpad.open(page);
    await pad.draw(hexagon(HEXAGON));
    await pad.shows('flowchart TD', '    n1{{"Node 1"}}');
    await pad.label(middle(HEXAGON), 'Sort');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      pad.button('save').click(),
    ]);
    const saved = await readFile(await download.path(), 'utf8');
    const file = JSON.parse(saved) as {
      version: number;
      document: { nodes: { id: string; shape: string; label: string | null }[] };
    };
    expect(file.version).toBe(2);
    expect(file.document.nodes).toMatchObject([{ id: 'n1', shape: 'hexagon', label: 'Sort' }]);

    await pad.button('new').click();
    await pad.holds({ nodes: 0, connections: 0, sketch: 0 });
    await openFile(pad, 'hexagon.dmd.json', saved);
    await pad.shows('flowchart TD', '    n1{{"Sort"}}');
    await pad.holds({ nodes: 1, connections: 0, sketch: 0 });

    // Undo carries on from the file: first the label, then the hexagon.
    await pad.button('undo').click();
    await pad.shows('flowchart TD', '    n1{{"Node 1"}}');
    await pad.button('undo').click();
    await pad.holds({ nodes: 0, connections: 0, sketch: 1 });
  });
});

test.describe('a side drawn twice (User Story 3)', () => {
  test('the shape is recognized, the extra stroke goes with it, and undo returns all five', async ({
    page,
  }) => {
    const pad = await Sketchpad.open(page);

    // Four sides, one stroke each, and the top side again.
    await pad.draw(rectangle(A, 4, { retrace: 0 }));
    await pad.shows('flowchart TD', '    n1["Node 1"]');
    await pad.holds({ nodes: 1, connections: 0, sketch: 0 });
    await expect(pad.status).toHaveText('Converted 1 shape.');

    await pad.button('undo').click();
    await pad.holds({ nodes: 0, connections: 0, sketch: 5 });
    await expect(pad.status).toHaveText(UNDONE);
    await pad.button('redo').click();
    await pad.holds({ nodes: 1, connections: 0, sketch: 0 });
  });

  test('the two strokes of the side wait as ink until the rest of the shape is drawn', async ({
    page,
  }) => {
    const pad = await Sketchpad.open(page);
    const [top, right, bottom, left, again] = rectangle(A, 4, { retrace: 0 });

    await pad.draw([top!, again!]);
    await pad.pausePasses();
    await pad.holds({ nodes: 0, connections: 0, sketch: 2 });

    await pad.draw([right!, bottom!, left!]);
    await pad.shows('flowchart TD', '    n1["Node 1"]');
    await pad.holds({ nodes: 1, connections: 0, sketch: 0 });
  });
});

test.describe('a long shape drawn at an angle (User Story 4)', () => {
  // 200 by 80 about (180, 200).
  const LONG = box(80, 160, 200, 80);

  test('a slanted long rectangle becomes an upright node where it was drawn', async ({ page }) => {
    const pad = await Sketchpad.open(page);

    await pad.draw(rectangle(LONG, 1, { tilt: 40 }));
    await pad.shows('flowchart TD', '    n1["Node 1"]');
    await pad.holds({ nodes: 1, connections: 0, sketch: 0 });

    // The tidy node is the upright box: its left end, which the slanted drawing never
    // reached, takes the double-click for a label.
    await pad.label({ x: 90, y: 200 }, 'Wide');
    await pad.shows('flowchart TD', '    n1["Wide"]');

    // A square on its corner is still a diamond.
    await pad.draw(rectangle(box(400, 140, 110, 110), 1, { tilt: 45 }));
    await pad.shows('flowchart TD', '    n1["Wide"]', '    n2{"Node 2"}');

    // Undo gives the strokes of the square back as they were drawn.
    await pad.button('undo').click();
    await pad.shows('flowchart TD', '    n1["Wide"]');
    await pad.holds({ nodes: 1, connections: 0, sketch: 1 });
    await expect(pad.status).toHaveText(UNDONE);
  });

  test('an arrow drawn from the slanted outline in the same pause attaches to it', async ({
    page,
  }) => {
    const pad = await Sketchpad.open(page);
    const other = box(420, 320, 140, 80);
    // 3 px beyond the far end of the bar as it is drawn at 40 degrees.
    const angle = (40 * Math.PI) / 180;
    const end = { x: 180 + 103 * Math.cos(angle), y: 200 + 103 * Math.sin(angle) };

    await pad.draw(
      rectangle(LONG, 1, { tilt: 40 }),
      rectangle(other),
      arrow(end, side(other, 'left')),
    );
    await pad.shows('flowchart LR', '    n1["Node 1"]', '    n2["Node 2"]', '    n1 --> n2');
    await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
  });
});
