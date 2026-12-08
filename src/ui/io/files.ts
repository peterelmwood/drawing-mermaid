import {
  MAX_FILE_BYTES,
  MESSAGE_TOO_LARGE,
  parseSavedResult,
  type ParseResult,
} from '../../core/persistence';
import { FILE_UNREADABLE } from '../messages';

/** The name a saved result is downloaded under (contracts/ui-contract.md). */
export const FILE_NAME = 'drawing.dmd.json';

/** The part of a chosen file that opening needs. */
export type ReadableFile = Pick<File, 'size' | 'text'>;

/** The parts of the browser's `URL` that downloading needs. */
export type ObjectUrls = Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;

/** What downloading needs from the browser. */
export interface DownloadEnvironment {
  readonly page: Document;
  readonly urls: ObjectUrls;
  /** Runs a task a little later, once the browser has started the download. */
  readonly later: (task: () => void) => void;
}

/**
 * Hands text to the browser as a file download. Nothing leaves the device: the file is made
 * in the page and saved by the browser (FR-037, FR-049).
 */
export function downloadText(
  environment: DownloadEnvironment,
  text: string,
  fileName: string = FILE_NAME,
): void {
  const { page, urls } = environment;
  const url = urls.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = page.createElement('a');
  link.href = url;
  link.download = fileName;
  link.hidden = true;
  page.body.append(link);
  link.click();
  link.remove();
  // Some browsers abandon a download whose address is withdrawn straight away.
  environment.later(() => {
    urls.revokeObjectURL(url);
  });
}

/**
 * Reads a chosen file as a saved result. A file that is too large is refused before it is
 * read, an unreadable one is reported as such, and everything else is decided by the format's
 * own checks. A refusal never touches the current drawing (FR-040, FR-041).
 */
export async function readSavedResult(file: ReadableFile): Promise<ParseResult> {
  if (file.size > MAX_FILE_BYTES) {
    return {
      ok: false,
      error: MESSAGE_TOO_LARGE,
      check: 0,
      detail: `the file has ${file.size} bytes; the limit is ${MAX_FILE_BYTES}`,
    };
  }
  let text: string;
  try {
    text = await file.text();
  } catch (error) {
    return { ok: false, error: FILE_UNREADABLE, check: 0, detail: String(error) };
  }
  return parseSavedResult(text);
}
