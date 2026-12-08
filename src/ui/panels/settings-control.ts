import { pauseMsFromSeconds, secondsFromPauseMs } from '../../core/session';

export interface PauseControlOptions {
  /** The pause duration to show at first, in milliseconds. */
  readonly initialMs: number;
  /** Called with the new duration when a valid value is entered. */
  readonly onChange: (pauseMs: number) => void;
  /** Called with an explanation when an invalid value is entered. */
  readonly onInvalid: (message: string) => void;
}

export interface PauseControl {
  /** The pause duration in force, in milliseconds. */
  readonly pauseMs: number;
}

/**
 * The pause-duration control: seconds with one decimal place (FR-044). A valid value applies
 * at once; an invalid one is refused with an explanation and the control goes back to the
 * value in force (FR-045, FR-046).
 */
export function createPauseControl(
  input: HTMLInputElement,
  options: PauseControlOptions,
): PauseControl {
  let pauseMs = options.initialMs;
  input.value = secondsFromPauseMs(pauseMs);

  input.addEventListener('change', () => {
    const entered = pauseMsFromSeconds(input.value);
    if (!entered.ok) {
      input.value = secondsFromPauseMs(pauseMs);
      options.onInvalid(entered.error);
      return;
    }
    const changed = entered.value !== pauseMs;
    pauseMs = entered.value;
    input.value = secondsFromPauseMs(pauseMs);
    if (changed) {
      options.onChange(pauseMs);
    }
  });

  return {
    get pauseMs() {
      return pauseMs;
    },
  };
}
