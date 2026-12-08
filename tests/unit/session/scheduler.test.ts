import { describe, expect, it } from 'vitest';
import { ConversionScheduler, type Timers } from '../../../src/core/session';

interface Handle {
  readonly number: number;
}

/** Timers that only run when the test says so, and remember what was asked of them. */
class FakeTimers implements Timers {
  /** Every `set` call, in order. */
  readonly sets: { readonly handle: Handle; readonly delayMs: number }[] = [];
  /** The handle given to every `clear` call, in order. */
  readonly clears: unknown[] = [];
  private readonly callbacks = new Map<Handle, () => void>();

  set(callback: () => void, delayMs: number): Handle {
    const handle: Handle = { number: this.sets.length + 1 };
    this.sets.push({ handle, delayMs });
    this.callbacks.set(handle, callback);
    return handle;
  }

  clear(handle: unknown): void {
    this.clears.push(handle);
    this.callbacks.delete(handle as Handle);
  }

  /** The handles of the timers that have been set and neither cleared nor fired. */
  get pending(): Handle[] {
    return [...this.callbacks.keys()];
  }

  /** The handle that the most recent `set` call returned. */
  get lastHandle(): Handle {
    return this.sets[this.sets.length - 1]!.handle;
  }

  /** Lets the only pending timer run out. */
  elapse(): void {
    const pending = this.pending;
    if (pending.length !== 1) {
      throw new Error(`expected exactly one pending timer but there are ${pending.length}`);
    }
    const handle = pending[0]!;
    const callback = this.callbacks.get(handle)!;
    this.callbacks.delete(handle);
    callback();
  }
}

interface Rig {
  readonly timers: FakeTimers;
  readonly scheduler: ConversionScheduler;
  /** The scheduler's state at each call of `onPause`. */
  readonly pauses: string[];
  /** How many times the pause duration has been read. */
  readonly reads: () => number;
  readonly setPauseMs: (value: number) => void;
}

function rig(initialPauseMs = 1500): Rig {
  const timers = new FakeTimers();
  const pauses: string[] = [];
  let pauseMs = initialPauseMs;
  let reads = 0;
  const scheduler: ConversionScheduler = new ConversionScheduler({
    timers,
    pauseMs: () => {
      reads += 1;
      return pauseMs;
    },
    onPause: () => {
      pauses.push(scheduler.state);
    },
  });
  return {
    timers,
    scheduler,
    pauses,
    reads: () => reads,
    setPauseMs: (value) => {
      pauseMs = value;
    },
  };
}

describe('ConversionScheduler', () => {
  describe('at the start', () => {
    it('is idle with no timer, and has not read the pause duration', () => {
      const { scheduler, timers, pauses, reads } = rig();
      expect(scheduler.state).toBe('idle');
      expect(timers.sets).toEqual([]);
      expect(timers.clears).toEqual([]);
      expect(pauses).toEqual([]);
      expect(reads()).toBe(0);
    });
  });

  describe('idle to drawing', () => {
    it('goes to drawing when a stroke begins, without touching the timers', () => {
      const { scheduler, timers, pauses } = rig();
      scheduler.strokeBegan();
      expect(scheduler.state).toBe('drawing');
      expect(timers.sets).toEqual([]);
      expect(timers.clears).toEqual([]);
      expect(pauses).toEqual([]);
    });
  });

  describe('drawing to waiting', () => {
    it('starts one timer for the pause duration when the stroke ends', () => {
      const { scheduler, timers, pauses } = rig(1500);
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      expect(scheduler.state).toBe('waiting');
      expect(timers.sets).toHaveLength(1);
      expect(timers.sets[0]!.delayMs).toBe(1500);
      expect(timers.pending).toEqual([timers.lastHandle]);
      expect(timers.clears).toEqual([]);
      expect(pauses).toEqual([]);
    });
  });

  describe('waiting to idle when the pause elapses', () => {
    it('calls onPause exactly once and is idle by the time it does', () => {
      const { scheduler, timers, pauses } = rig();
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      timers.elapse();
      expect(pauses).toEqual(['idle']);
      expect(scheduler.state).toBe('idle');
      expect(timers.pending).toEqual([]);
      expect(timers.sets).toHaveLength(1);
      expect(timers.clears).toEqual([]);
    });

    it('does not clear the spent timer when the next stroke begins', () => {
      const { scheduler, timers } = rig();
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      timers.elapse();
      scheduler.strokeBegan();
      expect(scheduler.state).toBe('drawing');
      expect(timers.clears).toEqual([]);
    });

    it('does not clear the spent timer when a later change cancels', () => {
      const { scheduler, timers } = rig();
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      timers.elapse();
      scheduler.cancel();
      expect(scheduler.state).toBe('idle');
      expect(timers.clears).toEqual([]);
    });

    it('calls onPause once per elapsed pause over several strokes', () => {
      const { scheduler, timers, pauses } = rig();
      for (let i = 0; i < 3; i++) {
        scheduler.strokeBegan();
        scheduler.strokeEnded();
        expect(pauses).toHaveLength(i);
        timers.elapse();
        expect(pauses).toHaveLength(i + 1);
        expect(scheduler.state).toBe('idle');
      }
      expect(timers.sets).toHaveLength(3);
      expect(timers.clears).toEqual([]);
    });
  });

  describe('waiting to drawing', () => {
    it('clears the timer it set when a stroke begins during the wait', () => {
      const { scheduler, timers, pauses } = rig();
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      const handle = timers.lastHandle;
      scheduler.strokeBegan();
      expect(scheduler.state).toBe('drawing');
      expect(timers.clears).toHaveLength(1);
      expect(timers.clears[0]).toBe(handle);
      expect(timers.pending).toEqual([]);
      expect(pauses).toEqual([]);
    });

    it('starts a new, full wait when that stroke ends', () => {
      const { scheduler, timers, pauses } = rig(1500);
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      const first = timers.lastHandle;
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      const second = timers.lastHandle;

      expect(scheduler.state).toBe('waiting');
      expect(second).not.toBe(first);
      expect(timers.sets.map((call) => call.delayMs)).toEqual([1500, 1500]);
      expect(timers.pending).toEqual([second]);
      expect(timers.clears).toEqual([first]);
      expect(pauses).toEqual([]);

      timers.elapse();
      expect(pauses).toEqual(['idle']);
      expect(scheduler.state).toBe('idle');
    });

    it('never calls onPause while a stroke is in progress, however many strokes follow', () => {
      const { scheduler, timers, pauses } = rig();
      for (let i = 0; i < 4; i++) {
        scheduler.strokeBegan();
        expect(timers.pending).toEqual([]);
        expect(scheduler.state).toBe('drawing');
        scheduler.strokeEnded();
        expect(timers.pending).toHaveLength(1);
      }
      expect(pauses).toEqual([]);
      expect(timers.sets).toHaveLength(4);
      expect(timers.clears).toEqual(timers.sets.slice(0, 3).map((call) => call.handle));
      timers.elapse();
      expect(pauses).toEqual(['idle']);
    });
  });

  describe('the pause duration', () => {
    it('is read once each time a wait starts, so a change applies to the next wait', () => {
      const { scheduler, timers, reads, setPauseMs } = rig(1500);
      scheduler.strokeBegan();
      expect(reads()).toBe(0);
      scheduler.strokeEnded();
      expect(reads()).toBe(1);

      setPauseMs(700);
      expect(timers.sets.map((call) => call.delayMs)).toEqual([1500]);
      timers.elapse();
      expect(reads()).toBe(1);

      scheduler.strokeBegan();
      scheduler.strokeEnded();
      expect(reads()).toBe(2);
      expect(timers.sets.map((call) => call.delayMs)).toEqual([1500, 700]);

      setPauseMs(10_000);
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      expect(reads()).toBe(3);
      expect(timers.sets.map((call) => call.delayMs)).toEqual([1500, 700, 10_000]);
    });

    it('is read again for the wait that restarts after a discarded stroke', () => {
      const { scheduler, timers, setPauseMs } = rig(1500);
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      setPauseMs(900);
      scheduler.strokeBegan();
      scheduler.strokeDiscarded();
      expect(timers.sets.map((call) => call.delayMs)).toEqual([1500, 900]);
    });
  });

  describe('drawing to idle when a stroke is discarded', () => {
    it('goes idle with no timer when no earlier stroke is waiting for its pause', () => {
      const { scheduler, timers, pauses } = rig();
      scheduler.strokeBegan();
      scheduler.strokeDiscarded();
      expect(scheduler.state).toBe('idle');
      expect(timers.sets).toEqual([]);
      expect(timers.clears).toEqual([]);
      expect(pauses).toEqual([]);
    });

    it('starts a fresh wait when an earlier stroke is still owed its pause', () => {
      const { scheduler, timers, pauses } = rig(1500);
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      const first = timers.lastHandle;
      scheduler.strokeBegan();
      scheduler.strokeDiscarded();
      const second = timers.lastHandle;

      expect(scheduler.state).toBe('waiting');
      expect(timers.sets.map((call) => call.delayMs)).toEqual([1500, 1500]);
      expect(timers.clears).toEqual([first]);
      expect(timers.pending).toEqual([second]);
      expect(pauses).toEqual([]);

      timers.elapse();
      expect(pauses).toEqual(['idle']);
      expect(scheduler.state).toBe('idle');
    });

    it('keeps owing the pause through several discarded strokes', () => {
      const { scheduler, timers, pauses } = rig();
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      scheduler.strokeBegan();
      scheduler.strokeDiscarded();
      scheduler.strokeBegan();
      scheduler.strokeDiscarded();
      expect(scheduler.state).toBe('waiting');
      expect(timers.sets).toHaveLength(3);
      expect(timers.pending).toEqual([timers.lastHandle]);
      timers.elapse();
      expect(pauses).toEqual(['idle']);
    });

    it('owes nothing once a pause has elapsed: a later tap starts no wait', () => {
      const { scheduler, timers, pauses } = rig();
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      timers.elapse();
      scheduler.strokeBegan();
      scheduler.strokeDiscarded();
      expect(scheduler.state).toBe('idle');
      expect(timers.sets).toHaveLength(1);
      expect(timers.pending).toEqual([]);
      expect(pauses).toEqual(['idle']);
    });
  });

  describe('cancel', () => {
    it('while waiting clears the timer it set and goes idle, and nothing fires later', () => {
      const { scheduler, timers, pauses } = rig();
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      const handle = timers.lastHandle;
      scheduler.cancel();
      expect(scheduler.state).toBe('idle');
      expect(timers.clears).toHaveLength(1);
      expect(timers.clears[0]).toBe(handle);
      expect(timers.pending).toEqual([]);
      expect(pauses).toEqual([]);
    });

    it('while waiting clears the timer only once', () => {
      const { scheduler, timers } = rig();
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      scheduler.cancel();
      scheduler.cancel();
      scheduler.strokeBegan();
      expect(timers.clears).toHaveLength(1);
    });

    it('while waiting means nothing is owed: a later tap starts no wait', () => {
      const { scheduler, timers, pauses } = rig();
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      scheduler.cancel();
      scheduler.strokeBegan();
      scheduler.strokeDiscarded();
      expect(scheduler.state).toBe('idle');
      expect(timers.sets).toHaveLength(1);
      expect(timers.pending).toEqual([]);
      expect(pauses).toEqual([]);
    });

    it('while idle stays idle and touches no timer', () => {
      const { scheduler, timers, pauses } = rig();
      scheduler.cancel();
      expect(scheduler.state).toBe('idle');
      expect(timers.sets).toEqual([]);
      expect(timers.clears).toEqual([]);
      expect(pauses).toEqual([]);
    });

    it('while drawing keeps the state drawing', () => {
      const { scheduler, timers } = rig();
      scheduler.strokeBegan();
      scheduler.cancel();
      expect(scheduler.state).toBe('drawing');
      expect(timers.sets).toEqual([]);
      expect(timers.clears).toEqual([]);
    });

    it('while drawing means that discarding that stroke goes idle with no timer', () => {
      const { scheduler, timers, pauses } = rig();
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      const first = timers.lastHandle;
      scheduler.strokeBegan();
      scheduler.cancel();
      expect(scheduler.state).toBe('drawing');
      scheduler.strokeDiscarded();

      expect(scheduler.state).toBe('idle');
      expect(timers.sets).toHaveLength(1);
      expect(timers.clears).toEqual([first]);
      expect(timers.pending).toEqual([]);
      expect(pauses).toEqual([]);
    });

    it('while drawing still lets that stroke start its own wait when it ends', () => {
      const { scheduler, timers, pauses } = rig(1500);
      scheduler.strokeBegan();
      scheduler.cancel();
      scheduler.strokeEnded();
      expect(scheduler.state).toBe('waiting');
      expect(timers.sets.map((call) => call.delayMs)).toEqual([1500]);
      timers.elapse();
      expect(pauses).toEqual(['idle']);
      expect(scheduler.state).toBe('idle');
    });
  });

  describe('timer handles', () => {
    it('clears each timer with the handle that set returned for it, and never twice', () => {
      const { scheduler, timers } = rig();
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      const first = timers.lastHandle;
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      const second = timers.lastHandle;
      scheduler.cancel();
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      const third = timers.lastHandle;
      scheduler.strokeBegan();
      scheduler.strokeDiscarded();
      const fourth = timers.lastHandle;

      expect(timers.clears).toHaveLength(3);
      expect(timers.clears[0]).toBe(first);
      expect(timers.clears[1]).toBe(second);
      expect(timers.clears[2]).toBe(third);
      expect(timers.pending).toEqual([fourth]);
    });

    it('never has more than one timer pending, even when strokes end back to back', () => {
      const { scheduler, timers, pauses } = rig();
      scheduler.strokeBegan();
      scheduler.strokeEnded();
      const first = timers.lastHandle;
      scheduler.strokeEnded();
      const second = timers.lastHandle;
      expect(scheduler.state).toBe('waiting');
      expect(timers.clears).toEqual([first]);
      expect(timers.pending).toEqual([second]);
      timers.elapse();
      expect(pauses).toEqual(['idle']);
    });
  });
});
