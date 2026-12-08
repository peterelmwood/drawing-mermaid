/** The timer functions the scheduler needs. The browser's are passed in by the UI; tests pass fakes. */
export interface Timers {
  set(callback: () => void, delayMs: number): unknown;
  clear(handle: unknown): void;
}

export type SchedulerState = 'idle' | 'drawing' | 'waiting';

export interface SchedulerOptions {
  readonly timers: Timers;
  /** The pause duration to use for the next wait. Read each time a wait starts. */
  readonly pauseMs: () => number;
  /** Called once when a pause has elapsed with no stroke in progress. */
  readonly onPause: () => void;
}

/**
 * Decides when an automatic conversion happens (data-model.md, Conversion scheduler): after
 * the configured pause since the last stroke ended, never while a stroke is in progress, and
 * never as a result of undo, redo, new or open.
 */
export class ConversionScheduler {
  private current: SchedulerState = 'idle';
  private timer: unknown = null;
  /** Whether a finished stroke is still waiting for its pause. */
  private owed = false;

  constructor(private readonly options: SchedulerOptions) {}

  get state(): SchedulerState {
    return this.current;
  }

  /** A stroke began: any wait in progress is put off until the stroke is over. */
  strokeBegan(): void {
    this.stopTimer();
    this.current = 'drawing';
  }

  /** A stroke ended and was added to the drawing: the pause starts from now. */
  strokeEnded(): void {
    this.owed = true;
    this.wait();
  }

  /**
   * A stroke ended without adding anything (a tap, or a cancelled stroke). If an earlier
   * stroke was still waiting for its pause, the pause starts again; otherwise nothing is due.
   */
  strokeDiscarded(): void {
    if (this.owed) {
      this.wait();
    } else {
      this.current = 'idle';
    }
  }

  /** Undo, redo, new or open happened: whatever conversion was due no longer is. */
  cancel(): void {
    this.owed = false;
    this.stopTimer();
    if (this.current === 'waiting') {
      this.current = 'idle';
    }
  }

  private wait(): void {
    this.stopTimer();
    this.current = 'waiting';
    this.timer = this.options.timers.set(() => {
      this.timer = null;
      this.owed = false;
      this.current = 'idle';
      this.options.onPause();
    }, this.options.pauseMs());
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      this.options.timers.clear(this.timer);
      this.timer = null;
    }
  }
}
