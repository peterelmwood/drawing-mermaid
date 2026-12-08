// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_FILE_BYTES, serialize } from '../../../src/core/persistence';
import {
  FILE_NAME,
  downloadText,
  readSavedResult,
  type ReadableFile,
} from '../../../src/ui/io/files';
import { sampleState } from '../../support/builders';

const TOO_LARGE =
  'This file is too large to be a drawing-mermaid result. Choose a file that was saved from this app.';
const NOT_JSON =
  'This file is not a drawing-mermaid result, or it is damaged. Choose a file that was saved from this app.';
const UNREADABLE =
  'The file could not be read. Check that it still exists, then try opening it again.';

describe('downloadText', () => {
  /** What was known about the download link at the moment it was clicked. */
  interface Click {
    readonly tag: string;
    readonly download: string;
    readonly href: string | null;
    readonly hidden: boolean;
    readonly inPage: boolean;
  }

  let clicks: Click[];
  let tasks: (() => void)[];
  const createObjectURL = vi.fn<(blob: Blob | MediaSource) => string>();
  const revokeObjectURL = vi.fn<(url: string) => void>();

  const onClick = (event: Event): void => {
    // The browser would start the download here; jsdom would try to follow the link.
    event.preventDefault();
    const link = event.target as HTMLAnchorElement;
    clicks.push({
      tag: link.tagName,
      download: link.download,
      href: link.getAttribute('href'),
      hidden: link.hasAttribute('hidden'),
      inPage: link.isConnected,
    });
  };

  const download = (text: string, fileName?: string): void => {
    const environment = {
      page: document,
      urls: { createObjectURL, revokeObjectURL },
      later: (task: () => void) => {
        tasks.push(task);
      },
    };
    if (fileName === undefined) {
      downloadText(environment, text);
    } else {
      downloadText(environment, text, fileName);
    }
  };

  beforeEach(() => {
    clicks = [];
    tasks = [];
    createObjectURL.mockReset().mockReturnValue('blob:fake/1');
    revokeObjectURL.mockReset();
    document.body.replaceChildren();
    document.addEventListener('click', onClick);
  });

  afterEach(() => {
    document.removeEventListener('click', onClick);
  });

  it('is saved under drawing.dmd.json unless another name is given', () => {
    expect(FILE_NAME).toBe('drawing.dmd.json');
  });

  it('makes an address for the text as a JSON file', async () => {
    download('{"format":"drawing-mermaid"}');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0]![0];
    expect(blob).toBeInstanceOf(Blob);
    expect((blob as Blob).type).toBe('application/json');
    await expect((blob as Blob).text()).resolves.toBe('{"format":"drawing-mermaid"}');
  });

  it('clicks a hidden link to that address that downloads drawing.dmd.json', () => {
    download('{}');
    expect(clicks).toEqual([
      { tag: 'A', download: 'drawing.dmd.json', href: 'blob:fake/1', hidden: true, inPage: true },
    ]);
  });

  it('downloads under the name it is given', () => {
    download('{}', 'flow.json');
    expect(clicks).toHaveLength(1);
    expect(clicks[0]!.download).toBe('flow.json');
    expect(clicks[0]!.href).toBe('blob:fake/1');
  });

  it('removes the link from the page', () => {
    download('{}');
    expect(document.querySelector('a')).toBeNull();
    expect(document.body.childElementCount).toBe(0);
  });

  it('withdraws the address only when the later task runs', () => {
    download('{}');
    expect(tasks).toHaveLength(1);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    tasks[0]!();
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:fake/1');
  });

  it('gives each download its own address', () => {
    download('{}');
    createObjectURL.mockReturnValue('blob:fake/2');
    download('{}');
    expect(clicks.map((click) => click.href)).toEqual(['blob:fake/1', 'blob:fake/2']);
    tasks[1]!();
    expect(revokeObjectURL.mock.calls).toEqual([['blob:fake/2']]);
  });
});

describe('readSavedResult', () => {
  const saved = serialize(sampleState());

  it('returns the drawing of a real saved result', async () => {
    const file = new File([saved], 'drawing.dmd.json', { type: 'application/json' });
    const result = await readSavedResult(file);
    expect(result).toEqual({ ok: true, value: sampleState() });
  });

  it('refuses a file larger than the limit without reading it', async () => {
    expect(MAX_FILE_BYTES).toBe(20 * 1024 * 1024);
    const text = vi.fn<() => Promise<string>>(() => Promise.resolve(saved));
    const result = await readSavedResult({ size: MAX_FILE_BYTES + 1, text });
    expect(result).toEqual({
      ok: false,
      error: TOO_LARGE,
      check: 0,
      detail: 'the file has 20971521 bytes; the limit is 20971520',
    });
    expect(text).not.toHaveBeenCalled();
  });

  it('reads a file of exactly the limit', async () => {
    const text = vi.fn<() => Promise<string>>(() => Promise.resolve(saved));
    const result = await readSavedResult({ size: MAX_FILE_BYTES, text });
    expect(text).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: true, value: sampleState() });
  });

  it('reports a file that cannot be read', async () => {
    const file: ReadableFile = {
      size: 10,
      text: () => Promise.reject(new Error('the file is gone')),
    };
    expect(await readSavedResult(file)).toEqual({
      ok: false,
      error: UNREADABLE,
      check: 0,
      detail: 'Error: the file is gone',
    });
  });

  it('returns the refusal of the format for text that is not JSON', async () => {
    const result = await readSavedResult(new File(['Dear diary'], 'diary.txt'));
    expect(result).toMatchObject({ ok: false, error: NOT_JSON, check: 1 });
  });

  it('returns the refusal of the format for JSON that is not a saved result', async () => {
    const result = await readSavedResult(new File(['{"format":"something else"}'], 'other.json'));
    expect(result).toMatchObject({
      ok: false,
      error:
        'This file is not a drawing-mermaid result. Choose a file that was saved from this app.',
      check: 2,
    });
  });
});
