import { fail, ok, type Result } from '../model';

/** Device preferences. They are not part of a saved result. */
export interface Settings {
  /** How long to wait after the last stroke before converting, in milliseconds. */
  readonly pauseMs: number;
}

export const MIN_PAUSE_MS = 500;
export const MAX_PAUSE_MS = 10_000;
export const DEFAULT_PAUSE_MS = 1500;
/** The pause is set in steps of a tenth of a second. */
export const PAUSE_STEP_MS = 100;

export const DEFAULT_SETTINGS: Settings = { pauseMs: DEFAULT_PAUSE_MS };

/** What the user is told when a pause duration is refused. */
export const PAUSE_RANGE_MESSAGE = 'Enter a value from 0.5 to 10 seconds.';

/** Whether a value is a pause duration the app accepts: a whole number of steps within the range. */
export function isValidPauseMs(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_PAUSE_MS &&
    value <= MAX_PAUSE_MS &&
    value % PAUSE_STEP_MS === 0
  );
}

/**
 * The pause duration that a typed number of seconds stands for. Text that is not a plain
 * number, or a number outside 0.5 to 10, is refused (FR-046); a number inside the range is
 * rounded to the nearest tenth of a second.
 */
export function pauseMsFromSeconds(text: string): Result<number> {
  const trimmed = text.trim();
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(trimmed)) {
    return fail(PAUSE_RANGE_MESSAGE);
  }
  const typedMs = Number(trimmed) * 1000;
  if (typedMs < MIN_PAUSE_MS || typedMs > MAX_PAUSE_MS) {
    return fail(PAUSE_RANGE_MESSAGE);
  }
  return ok(Math.round(typedMs / PAUSE_STEP_MS) * PAUSE_STEP_MS);
}

/** A pause duration as it is shown: seconds with one decimal place. */
export function secondsFromPauseMs(pauseMs: number): string {
  return (pauseMs / 1000).toFixed(1);
}
