/** The part of the browser's clipboard that copying needs. */
export type ClipboardWriter = Pick<Clipboard, 'writeText'>;

/**
 * Copies text to the clipboard. Returns whether it worked: the clipboard can be missing (an
 * insecure page, an old browser) or refuse (no permission), and neither is an exception to
 * the caller, which tells the user what to do instead (FR-023).
 */
export async function copyText(
  text: string,
  clipboard: ClipboardWriter | undefined,
): Promise<boolean> {
  if (clipboard === undefined) {
    return false;
  }
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
