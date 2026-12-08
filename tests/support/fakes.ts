// Stand-ins for the parts of the browser that the UI is given: timers, a drawing context, the
// renderer of the preview, and everything `startApp` needs. Also scripted pointer events.

import { vi, type Mock } from 'vitest';
import type { Point } from '../../src/core/model';
import type { Timers } from '../../src/core/session';
import type { AppEnvironment } from '../../src/ui/app';
import type { DrawingContext } from '../../src/ui/canvas/renderer';
import type { RenderDiagram } from '../../src/ui/panels/preview';

// --- Timers ---

/** A timer that has been set and has neither fired nor been cleared. */
export interface PendingTimer {
  readonly handle: number;
  readonly delayMs: number;
  readonly callback: () => void;
}

/** Timers that fire only when a test says so. */
export class FakeTimers implements Timers {
  /** The delay of every timer ever set, in order. */
  readonly delays: number[] = [];
  /** Every handle that was passed to `clear`, in order. */
  readonly cleared: unknown[] = [];
  private readonly waiting = new Map<number, PendingTimer>();
  private nextHandle = 1;

  set(callback: () => void, delayMs: number): number {
    const handle = this.nextHandle++;
    this.delays.push(delayMs);
    this.waiting.set(handle, { handle, delayMs, callback });
    return handle;
  }

  clear(handle: unknown): void {
    this.cleared.push(handle);
    if (typeof handle === 'number') {
      this.waiting.delete(handle);
    }
  }

  /** The timers that are waiting, oldest first. */
  get pending(): PendingTimer[] {
    return [...this.waiting.values()];
  }

  /** The delays of the timers that are waiting, oldest first. */
  get pendingDelays(): number[] {
    return this.pending.map((timer) => timer.delayMs);
  }

  /** Fires one waiting timer. */
  fire(timer: PendingTimer): void {
    if (!this.waiting.delete(timer.handle)) {
      throw new Error(`timer ${timer.handle} is not waiting`);
    }
    timer.callback();
  }

  /** Fires every waiting timer that was set with this delay. Throws when there is none. */
  fireDelay(delayMs: number): void {
    const due = this.pending.filter((timer) => timer.delayMs === delayMs);
    if (due.length === 0) {
      throw new Error(
        `no timer of ${delayMs} ms is waiting (waiting: ${this.pendingDelays.join(', ') || 'none'})`,
      );
    }
    for (const timer of due) {
      this.fire(timer);
    }
  }

  /** Fires every timer that is waiting now; timers set while they fire keep waiting. */
  fireAll(): void {
    for (const timer of this.pending) {
      if (this.waiting.has(timer.handle)) {
        this.fire(timer);
      }
    }
  }
}

// --- Drawing context ---

/** One thing done to a recording context: a method call, or a property assignment. */
export type ContextEntry =
  | {
      readonly kind: 'call';
      readonly name: string;
      readonly args: readonly unknown[];
      /** The value every assigned property had when the call was made. */
      readonly state: Readonly<Record<string, unknown>>;
    }
  | { readonly kind: 'set'; readonly name: string; readonly value: unknown };

export type ContextCall = Extract<ContextEntry, { kind: 'call' }>;

export type RecordingContext = DrawingContext & {
  /** Every method call and property assignment, in order. */
  readonly entries: ContextEntry[];
};

/** Names that test tooling looks up on any object; they are not drawing operations. */
const NOT_METHODS = new Set(['then', 'toJSON', 'asymmetricMatch', 'nodeType', '$$typeof']);

/**
 * A drawing context that draws nothing and records what it was asked to do. Text is measured
 * as 7 pixels for each UTF-16 unit.
 */
export function recordingContext(): RecordingContext {
  const entries: ContextEntry[] = [];
  const state = new Map<string, unknown>();
  const proxy = new Proxy(
    {},
    {
      get(_target, key) {
        if (typeof key !== 'string' || NOT_METHODS.has(key)) {
          return undefined;
        }
        if (key === 'entries') {
          return entries;
        }
        if (state.has(key)) {
          return state.get(key);
        }
        return (...args: unknown[]): unknown => {
          entries.push({ kind: 'call', name: key, args, state: Object.fromEntries(state) });
          return key === 'measureText' ? { width: 7 * String(args[0]).length } : undefined;
        };
      },
      set(_target, key, value: unknown) {
        if (typeof key === 'string') {
          state.set(key, value);
          entries.push({ kind: 'set', name: key, value });
        }
        return true;
      },
    },
  );
  return proxy as RecordingContext;
}

/** The method calls a context recorded, in order: all of them, or those of one method. */
export function callsOf(context: RecordingContext, name?: string): ContextCall[] {
  return context.entries.filter(
    (entry): entry is ContextCall =>
      entry.kind === 'call' && (name === undefined || entry.name === name),
  );
}

// --- Preview renderer ---

/** One request to draw a diagram, which the test settles when it chooses. */
export interface RenderRequest {
  readonly text: string;
  resolve(svg: string): void;
  reject(error?: Error): void;
}

export interface FakeRender {
  readonly render: RenderDiagram;
  /** Every request so far, in order. */
  readonly requests: RenderRequest[];
}

/** A renderer whose every render stays unfinished until the test resolves or rejects it. */
export function fakeRender(): FakeRender {
  const requests: RenderRequest[] = [];
  const render: RenderDiagram = (text) =>
    new Promise<string>((resolve, reject) => {
      requests.push({
        text,
        resolve,
        reject: (error = new Error('the diagram could not be drawn')) => {
          reject(error);
        },
      });
    });
  return { render, requests };
}

/** Lets promises that are already settled run their continuations. No time passes. */
export async function settle(turns = 20): Promise<void> {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve();
  }
}

// --- The app's environment ---

export interface FakeEnvironment {
  /** What to pass to `startApp`. */
  readonly environment: AppEnvironment;
  readonly timers: FakeTimers;
  /** What the preference storage holds. */
  readonly stored: Map<string, string>;
  /** The clipboard's `writeText`. It succeeds unless a test makes it fail. */
  readonly writeText: Mock<(text: string) => Promise<void>>;
  readonly createObjectURL: Mock<(blob: Blob | MediaSource) => string>;
  readonly revokeObjectURL: Mock<(url: string) => void>;
  /** The preview's render requests, for the test to resolve or reject. */
  readonly renders: RenderRequest[];
  /** Answers yes unless a test says otherwise. */
  readonly confirm: Mock<(message: string) => boolean>;
  /** The time `now` reports next. Each reading moves it on by `step` milliseconds. */
  readonly clock: { time: number; step: number };
  /** The elements the app asked to be told about when they change size. */
  readonly observed: HTMLElement[];
  /** The recording context of one of the canvas layers. */
  layer(name: 'document' | 'active'): RecordingContext;
  /** Tells the app that the observed elements changed size. */
  resize(): void;
}

/**
 * Everything `startApp` needs, with fakes a test can inspect and control. `overrides` replace
 * individual parts, for example `{ storage: null }` or `{ clipboard: undefined }`.
 */
export function fakeEnvironment(overrides: Partial<AppEnvironment> = {}): FakeEnvironment {
  const timers = new FakeTimers();
  const stored = new Map<string, string>();
  const writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());
  let urls = 0;
  const createObjectURL = vi.fn<(blob: Blob | MediaSource) => string>(() => `blob:fake/${++urls}`);
  const revokeObjectURL = vi.fn<(url: string) => void>();
  const { render, requests } = fakeRender();
  const confirm = vi.fn<(message: string) => boolean>(() => true);
  const clock = { time: 0, step: 1 };
  const contexts = new Map<HTMLCanvasElement, RecordingContext>();
  const resizeListeners: (() => void)[] = [];
  const observed: HTMLElement[] = [];

  const environment: AppEnvironment = {
    page: document,
    view: window,
    timers,
    storage: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => {
        stored.set(key, value);
      },
    },
    clipboard: { writeText },
    urls: { createObjectURL, revokeObjectURL },
    render,
    context: (canvas) => {
      let context = contexts.get(canvas);
      if (context === undefined) {
        context = recordingContext();
        contexts.set(canvas, context);
      }
      return context;
    },
    pixelRatio: () => 2,
    observeResize: (element, onResize) => {
      observed.push(element);
      resizeListeners.push(onResize);
    },
    confirm,
    now: () => {
      const time = clock.time;
      clock.time += clock.step;
      return time;
    },
    ...overrides,
  };

  return {
    environment,
    timers,
    stored,
    writeText,
    createObjectURL,
    revokeObjectURL,
    renders: requests,
    confirm,
    clock,
    observed,
    layer(name) {
      const canvas = environment.page.querySelector<HTMLCanvasElement>(
        `canvas[data-layer="${name}"]`,
      );
      const context = canvas === null ? undefined : contexts.get(canvas);
      if (context === undefined) {
        throw new Error(`the app has not asked for the context of the "${name}" layer`);
      }
      return context;
    },
    resize() {
      for (const listener of resizeListeners) {
        listener();
      }
    },
  };
}

// --- Pointer events ---

export interface PointerDetails {
  /** Where the pointer is, in the page's (client) coordinates. */
  readonly x: number;
  readonly y: number;
  /** The event's time stamp in milliseconds. Default 0. */
  readonly time?: number;
  /** Default 1. */
  readonly pointerId?: number;
  /** Default 0, the main button. */
  readonly button?: number;
  /** The positions the browser bundled into this one event, if any. */
  readonly coalesced?: readonly PointerEvent[];
}

/** A pointer event as the browser would send it, with a time stamp the test chooses. */
export function pointerEvent(type: string, details: PointerDetails): PointerEvent {
  const event = new PointerEvent(type, {
    pointerId: details.pointerId ?? 1,
    clientX: details.x,
    clientY: details.y,
    button: details.button ?? 0,
    bubbles: true,
    cancelable: true,
  });
  Object.defineProperty(event, 'timeStamp', { value: details.time ?? 0 });
  // Handed over as they are: jsdom would give back copies without their time stamps.
  const bundled = details.coalesced ?? [];
  Object.defineProperty(event, 'getCoalescedEvents', {
    value: () => [...bundled],
    configurable: true,
  });
  return event;
}

/** Sends one pointer event to an element. Returns the event, so its outcome can be checked. */
export function sendPointer(target: Element, type: string, details: PointerDetails): PointerEvent {
  const event = pointerEvent(type, details);
  target.dispatchEvent(event);
  return event;
}

export interface StrokeOptions {
  /** The time stamp of the press; each point follows at its own `t` after it. Default 0. */
  readonly startTime?: number;
  readonly pointerId?: number;
}

/**
 * Draws a stroke on an element the way a pointer would: a press at the first point, a move
 * to each of the others, and a release at the last. The points are in client coordinates.
 */
export function drawStroke(
  target: Element,
  points: readonly Point[],
  options: StrokeOptions = {},
): void {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) {
    throw new Error('a stroke needs at least one point');
  }
  const startTime = options.startTime ?? 0;
  const details = (point: Point): PointerDetails => ({
    x: point.x,
    y: point.y,
    time: startTime + point.t,
    ...(options.pointerId === undefined ? {} : { pointerId: options.pointerId }),
  });
  sendPointer(target, 'pointerdown', details(first));
  for (const point of points.slice(1)) {
    sendPointer(target, 'pointermove', details(point));
  }
  sendPointer(target, 'pointerup', details(last));
}

/** A press and release on the same spot at the same moment. */
export function tap(target: Element, x: number, y: number, time: number): void {
  sendPointer(target, 'pointerdown', { x, y, time });
  sendPointer(target, 'pointerup', { x, y, time });
}
