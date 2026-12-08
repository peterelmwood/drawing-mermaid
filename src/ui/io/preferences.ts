import { DEFAULT_PAUSE_MS, isValidPauseMs } from '../../core/session';

/** The one key under which the pause duration is remembered on this device (FR-045). */
export const PAUSE_KEY = 'drawing-mermaid.pauseMs';

export type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * The remembered pause duration, or the default when nothing valid is stored or storage
 * cannot be used (private browsing, storage turned off).
 */
export function loadPauseMs(storage: PreferenceStorage | null): number {
  let stored: string | null;
  try {
    stored = storage?.getItem(PAUSE_KEY) ?? null;
  } catch {
    return DEFAULT_PAUSE_MS;
  }
  if (stored === null || !/^\d+$/.test(stored)) {
    return DEFAULT_PAUSE_MS;
  }
  const value = Number(stored);
  return isValidPauseMs(value) ? value : DEFAULT_PAUSE_MS;
}

/** Remembers the pause duration. A failure to store it is not an error: the setting still applies. */
export function savePauseMs(storage: PreferenceStorage | null, pauseMs: number): void {
  try {
    storage?.setItem(PAUSE_KEY, String(pauseMs));
  } catch {
    // Storage is full or turned off; the setting lasts until the page is closed.
  }
}

/** The browser's local storage, or `null` where reading it is not allowed. */
export function localStorageOrNull(source: { readonly localStorage: Storage }): Storage | null {
  try {
    return source.localStorage;
  } catch {
    return null;
  }
}
