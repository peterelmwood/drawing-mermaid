// The in-browser performance budgets (plan, Performance budgets; spec SC-006 and SC-007), on
// a drawing of 500 strokes and 100 converted elements:
//
//   PB-1  handling one pointer move: median at most 1 ms, 95th percentile at most 4 ms
//   PB-3  from the pause elapsing to the canvas and Mermaid text being updated: at most 100 ms
//   PB-4  drawing the preview of a 25-element diagram: at most 250 ms (reported at 100 elements)
//
// Chromium only: the budgets are defined on one engine so that the numbers mean one thing.

import { expect, test, type Page } from '@playwright/test';
import { serialize } from '../../src/core/persistence';
import { convertedDiagram, largeDrawing } from '../support/large-drawing';
import { Sketchpad } from './support/draw';

test.skip(({ browserName }) => browserName !== 'chromium', 'budgets are measured in Chromium');
// Timings are not shared with other tests in this file.
test.describe.configure({ mode: 'serial' });

/** Half size, so that the whole drawing is on a canvas of ordinary size. */
const SCALE = 0.5;

async function openDrawing(page: Page, name: string, content: string): Promise<void> {
  await page.getByTestId('open-file').setInputFiles({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(content),
  });
}

async function openLargeDrawing(page: Page): Promise<Sketchpad> {
  const pad = await Sketchpad.open(page, { pauseSeconds: 0.5 });
  // Let the preview's renderer finish loading, so that it is not part of what is timed.
  await pad.rendererLoaded();
  const large = largeDrawing({ scale: SCALE, pending: 400, kind: 'scribbles' });
  expect(large.document.strokes).toHaveLength(500);
  await openDrawing(page, 'large.dmd.json', serialize(large));
  await pad.holds({ nodes: 60, connections: 40, sketch: 400 });
  await pad.previewReady();
  return pad;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

function percentile(values: readonly number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * share) - 1)]!;
}

test('PB-1: a pointer move is handled within 1 ms (median) and 4 ms (95th percentile)', async ({
  page,
}) => {
  const pad = await openLargeDrawing(page);
  // The time the page takes to deal with each move of a stroke, start to finish.
  const times = await pad.canvas.evaluate((surface) => {
    const bounds = surface.getBoundingClientRect();
    const send = (type: string, x: number, y: number): void => {
      surface.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 7,
          pointerType: 'pen',
          isPrimary: true,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
          clientX: bounds.left + x,
          clientY: bounds.top + y,
          bubbles: true,
          cancelable: true,
        }),
      );
    };
    const taken: number[] = [];
    send('pointerdown', 100, 100);
    for (let move = 1; move <= 400; move++) {
      const x = 100 + move;
      const y = 100 + 60 * Math.sin(move / 20);
      const before = performance.now();
      send('pointermove', x, y);
      taken.push(performance.now() - before);
    }
    send('pointerup', 500, 100);
    return taken;
  });
  await pad.holds({ sketch: 401 });

  const middle = median(times);
  const high = percentile(times, 0.95);
  test.info().annotations.push({
    type: 'PB-1',
    description: `median ${middle.toFixed(2)} ms, 95th percentile ${high.toFixed(2)} ms`,
  });
  console.log(`PB-1 pointer move: median ${middle.toFixed(2)} ms, p95 ${high.toFixed(2)} ms`);
  expect(middle).toBeLessThanOrEqual(1);
  expect(high).toBeLessThanOrEqual(4);
});

test('PB-3: the canvas and the Mermaid text are updated within 100 ms of the pause elapsing', async ({
  page,
}) => {
  const pad = await openLargeDrawing(page);
  await expect(pad.pause).toHaveValue('0.5');
  const PAUSE_MS = 500;
  const CONVERSIONS = 5;

  // A rectangle is drawn in free space, and the page notes when the pen is lifted and when
  // the Mermaid text changes; the canvas is updated in the same step, just before the text.
  // The first conversion is the hardest: nothing about the 400 sketch strokes of the opened
  // file has been worked out yet, and the code has not run before.
  const lateness: number[] = [];
  for (let turn = 0; turn < CONVERSIONS; turn++) {
    lateness.push(
      await page.evaluate(
        ({ pauseMs, top }) =>
          new Promise<number>((resolve) => {
            const surface = document.querySelector<HTMLElement>('[data-testid="canvas"]')!;
            const text = document.querySelector<HTMLElement>('[data-testid="mermaid-text"]')!;
            const bounds = surface.getBoundingClientRect();
            const send = (type: string, x: number, y: number): void => {
              surface.dispatchEvent(
                new PointerEvent(type, {
                  pointerId: 7,
                  isPrimary: true,
                  button: 0,
                  buttons: type === 'pointerup' ? 0 : 1,
                  clientX: bounds.left + x,
                  clientY: bounds.top + y,
                  bubbles: true,
                  cancelable: true,
                }),
              );
            };
            const corners: [number, number][] = [
              [900, top],
              [1000, top],
              [1000, top + 60],
              [900, top + 60],
              [900, top],
            ];
            send('pointerdown', 900, top);
            for (let corner = 1; corner < corners.length; corner++) {
              const [fromX, fromY] = corners[corner - 1]!;
              const [toX, toY] = corners[corner]!;
              for (let step = 1; step <= 10; step++) {
                send(
                  'pointermove',
                  fromX + ((toX - fromX) * step) / 10,
                  fromY + ((toY - fromY) * step) / 10,
                );
              }
            }
            let lifted = 0;
            const observer = new MutationObserver(() => {
              observer.disconnect();
              resolve(performance.now() - lifted - pauseMs);
            });
            observer.observe(text, { childList: true, characterData: true, subtree: true });
            lifted = performance.now();
            send('pointerup', 900, top);
          }),
        { pauseMs: PAUSE_MS, top: 40 + turn * 100 },
      ),
    );
    await pad.holds({ nodes: 61 + turn, sketch: 400 });
    // The preview of the result is drawn before the next turn, as it would be for a person.
    await pad.previewReady();
  }

  const typical = median(lateness);
  const worst = Math.max(...lateness);
  const all = lateness.map((value) => value.toFixed(1)).join(', ');
  test.info().annotations.push({ type: 'PB-3', description: `${all} ms` });
  console.log(`PB-3 pause elapsed to text updated: ${all} ms (first is after opening the file)`);
  expect(Math.min(...lateness)).toBeGreaterThanOrEqual(0);
  expect(typical).toBeLessThanOrEqual(100);
  // SC-006: even the hardest conversion shows its result within 0.3 s.
  expect(worst).toBeLessThanOrEqual(300);
});

test('PB-4: the preview of a 25-element diagram is drawn within 250 ms', async ({ page }) => {
  const pad = await Sketchpad.open(page);
  await pad.rendererLoaded();

  const renderMs = async (nodes: number, links: number): Promise<number> => {
    await openDrawing(
      page,
      `${String(nodes + links)}.dmd.json`,
      serialize(convertedDiagram(nodes, links, SCALE)),
    );
    await pad.holds({ nodes, connections: links });
    await pad.previewReady();
    await expect(pad.preview.locator('svg .node')).toHaveCount(nodes);
    return Number(await pad.preview.getAttribute('data-render-ms'));
  };

  // A small diagram first, so that the renderer has drawn a flowchart before it is timed.
  await renderMs(2, 1);
  const small = await renderMs(15, 10);
  const large = await renderMs(60, 40);

  test
    .info()
    .annotations.push(
      { type: 'PB-4', description: `25 elements: ${String(small)} ms` },
      { type: 'PB-4 (reported)', description: `100 elements: ${String(large)} ms` },
    );
  console.log(
    `PB-4 preview render: 25 elements ${String(small)} ms, 100 elements ${String(large)} ms`,
  );
  expect(small).toBeGreaterThan(0);
  expect(small).toBeLessThanOrEqual(250);
});
