// The app's real page, for tests that run in jsdom.

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const INDEX_HTML = resolve(dirname(fileURLToPath(import.meta.url)), '../../index.html');

/**
 * Puts the body of the real `index.html` into the test's document, without the script that
 * starts the app, so that tests run against the real markup and test ids. Whatever the body
 * held before is replaced. Returns the document.
 */
export function loadPage(): Document {
  const parsed = new DOMParser().parseFromString(readFileSync(INDEX_HTML, 'utf8'), 'text/html');
  for (const script of parsed.querySelectorAll('script')) {
    script.remove();
  }
  document.body.innerHTML = parsed.body.innerHTML;
  return document;
}
