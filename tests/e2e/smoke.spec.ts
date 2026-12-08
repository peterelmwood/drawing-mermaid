// The app loads, shows every region and control of contracts/ui-contract.md, and reports no
// errors (T005, T017).

import { expect, test } from '@playwright/test';

test('loads with every region and control, and without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });

  await page.goto('/');
  await expect(page).toHaveTitle(/drawing-mermaid/i);

  for (const region of ['toolbar', 'canvas', 'mermaid-text', 'mermaid-preview', 'status']) {
    await expect(page.getByTestId(region)).toBeVisible();
  }
  for (const [control, name] of [
    ['undo', 'Undo'],
    ['redo', 'Redo'],
    ['new', 'New'],
    ['open', 'Open'],
    ['save', 'Save'],
    ['copy', 'Copy Mermaid'],
  ] as const) {
    await expect(page.getByTestId(control)).toBeVisible();
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute(
      'data-testid',
      control,
    );
  }
  await expect(page.getByRole('spinbutton')).toHaveAttribute('data-testid', 'pause-seconds');

  // Nothing has been drawn: guidance instead of text, nothing to undo, redo or copy.
  await expect(page.getByTestId('mermaid-text')).toHaveAttribute('data-empty', 'true');
  await expect(page.getByTestId('mermaid-text')).toContainText('Draw boxes, circles or diamonds');
  await expect(page.getByTestId('mermaid-preview')).toHaveAttribute('data-state', 'empty');
  await expect(page.getByTestId('undo')).toBeDisabled();
  await expect(page.getByTestId('redo')).toBeDisabled();
  await expect(page.getByTestId('copy')).toBeDisabled();
  await expect(page.getByTestId('unsaved')).toBeHidden();
  await expect(page.getByTestId('pause-seconds')).toHaveValue('1.5');

  // The preview's renderer is fetched in the background; that must not fail either.
  await expect(page.getByTestId('mermaid-preview')).toHaveAttribute('data-renderer', 'ready', {
    timeout: 20_000,
  });
  expect(errors).toEqual([]);
});
