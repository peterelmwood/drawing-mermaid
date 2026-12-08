// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { copyText } from '../../../src/ui/io/clipboard';

describe('copyText', () => {
  it('resolves true when the clipboard takes the text', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());
    await expect(copyText('flowchart TD', { writeText })).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('flowchart TD');
  });

  it('resolves false when the clipboard refuses', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(() =>
      Promise.reject(new Error('no permission')),
    );
    await expect(copyText('flowchart TD', { writeText })).resolves.toBe(false);
    expect(writeText).toHaveBeenCalledWith('flowchart TD');
  });

  it('resolves false when writing throws at once', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(() => {
      throw new Error('not allowed');
    });
    await expect(copyText('flowchart TD', { writeText })).resolves.toBe(false);
  });

  it('resolves false when there is no clipboard', async () => {
    await expect(copyText('flowchart TD', undefined)).resolves.toBe(false);
  });
});
