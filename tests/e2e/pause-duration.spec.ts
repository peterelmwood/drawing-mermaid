// User Story 5: choose how long the app waits before converting (spec, acceptance scenarios 1 to 4).

import { expect, test } from '@playwright/test';
import { Sketchpad, box, rectangle } from './support/draw';

const A = box(60, 60, 140, 80);
const B = box(340, 60, 140, 80);

/** How long after the pen is lifted the next conversion shows, in milliseconds. */
async function timeToConvert(pad: Sketchpad, nodes: number): Promise<number> {
  const lifted = Date.now();
  await pad.holds({ nodes });
  return Date.now() - lifted;
}

test('conversion waits for the default pause of 1.5 seconds', async ({ page }) => {
  const pad = await Sketchpad.open(page, { pauseSeconds: null });
  await expect(pad.pause).toHaveValue('1.5');

  await pad.draw(rectangle(A));
  // Still a sketch a second after the pen was lifted ...
  await page.waitForTimeout(1000);
  await pad.holds({ nodes: 0, sketch: 1 });
  // ... and converted soon after the pause has passed.
  await pad.holds({ nodes: 1, sketch: 0 });
});

test('a new pause applies at once, without restarting', async ({ page }) => {
  const pad = await Sketchpad.open(page, { pauseSeconds: null });
  await pad.setPause('0.5');
  await expect(pad.status).toHaveText(
    'Your sketch is now converted 0.5 seconds after you stop drawing.',
  );
  await expect(pad.pause).toHaveValue('0.5');
  await pad.draw(rectangle(A));
  const short = await timeToConvert(pad, 1);
  expect(short).toBeGreaterThanOrEqual(400);
  expect(short).toBeLessThan(1400);

  await pad.setPause('2.5');
  await expect(pad.pause).toHaveValue('2.5');
  await pad.draw(rectangle(B));
  await page.waitForTimeout(1500);
  await pad.holds({ nodes: 1, sketch: 1 });
  await pad.holds({ nodes: 2, sketch: 0 });
});

test('the pause is remembered when the app is opened again', async ({ page }) => {
  const pad = await Sketchpad.open(page, { pauseSeconds: null });
  await pad.setPause('0.7');
  await expect(pad.pause).toHaveValue('0.7');

  await page.reload();
  await expect(pad.pause).toHaveValue('0.7');
  // It is in effect too, not just shown.
  await pad.draw(rectangle(A));
  expect(await timeToConvert(pad, 1)).toBeLessThan(1400);
});

test('a value outside the range is refused with the range, and the pause is kept', async ({
  page,
}) => {
  const pad = await Sketchpad.open(page, { pauseSeconds: null });
  await pad.setPause('0.8');
  await expect(pad.pause).toHaveValue('0.8');

  for (const refused of ['0.2', '11', '-1', '']) {
    await pad.setPause(refused);
    await expect(pad.status).toHaveText('Enter a value from 0.5 to 10 seconds.');
    await expect(pad.status).toHaveAttribute('data-kind', 'error');
    await expect(pad.pause).toHaveValue('0.8');
    // A valid value in between clears the message, so each refusal is seen afresh.
    await pad.setPause('0.8');
  }

  // The limits themselves are accepted.
  await pad.setPause('10');
  await expect(pad.pause).toHaveValue('10.0');
  await pad.setPause('0.5');
  await expect(pad.pause).toHaveValue('0.5');
  await expect(pad.status).not.toHaveAttribute('data-kind', 'error');
});
