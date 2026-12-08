// The app sends nothing anywhere and needs no network once it has loaded (FR-049).

import { expect, test } from '@playwright/test';
import { Sketchpad, arrow, box, middle, rectangle, side } from './support/draw';

const A = box(60, 60, 140, 80);
const B = box(340, 60, 140, 80);

test('makes no request outside its own origin, and works with the network off', async ({
  page,
  context,
  baseURL,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    requests.push(request.url());
  });

  const pad = await Sketchpad.open(page);
  // The preview's renderer is fetched in the background after the page has loaded.
  await pad.rendererLoaded();
  await context.setOffline(true);
  const beforeOffline = requests.length;

  await pad.draw(rectangle(A), rectangle(B), arrow(side(A, 'right'), side(B, 'left')));
  await pad.holds({ nodes: 2, connections: 1, sketch: 0 });
  await pad.shows('flowchart LR', '    n1["Node 1"]', '    n2["Node 2"]', '    n1 --> n2');
  await pad.previewReady();

  await pad.label(middle(A), 'Offline');
  await expect(pad.preview.locator('svg')).toContainText('Offline');
  await pad.button('undo').click();
  await pad.button('redo').click();
  await expect(pad.text).toContainText('n1["Offline"]');

  const [download] = await Promise.all([page.waitForEvent('download'), pad.button('save').click()]);
  expect(download.suggestedFilename()).toBe('drawing.dmd.json');
  await expect(pad.status).not.toHaveAttribute('data-kind', 'error');

  // Everything that was fetched came from the app's own address, and working offline fetched
  // nothing but the saved file, which the page hands over from memory.
  const outside = requests.filter(
    (url) => !url.startsWith(baseURL!) && !url.startsWith('blob:') && !url.startsWith('data:'),
  );
  expect(outside).toEqual([]);
  expect(requests.slice(beforeOffline).filter((url) => !url.startsWith('blob:'))).toEqual([]);
});
