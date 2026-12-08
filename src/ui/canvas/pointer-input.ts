import type { Vec } from '../../core/geometry';
import type { Point } from '../../core/model';
import type { StrokeCapture } from '../../core/session';

/** Two taps count as a double tap when they are no further apart than this, in time and place. */
export const DOUBLE_TAP_MS = 450;
export const DOUBLE_TAP_PX = 24;

export interface PointerInputOptions {
  /** The drawing surface. Positions are measured from its top-left corner. */
  readonly target: HTMLElement;
  readonly capture: StrokeCapture;
  /** A stroke began at this point. */
  readonly onBegin: (point: Point) => void;
  /** The stroke in progress grew by the piece between these two points. */
  readonly onSegment: (from: Point, to: Point) => void;
  /** The stroke is over. `null` means it left nothing behind: it was a tap, or was cancelled. */
  readonly onEnd: (points: readonly Point[] | null) => void;
  /** The same spot was tapped or clicked twice in quick succession. */
  readonly onDoubleTap: (point: Vec) => void;
}

/**
 * Turns the browser's pointer events on the drawing surface into strokes (FR-001, FR-003):
 * mouse, touch and pen alike, one pointer at a time. Each move draws only the newest piece
 * of the stroke. Returns a function that stops listening.
 */
export function attachPointerInput(options: PointerInputOptions): () => void {
  const { target, capture } = options;
  let origin = { left: 0, top: 0 };
  /** The pointer that is drawing, or `null`. */
  let drawing: number | null = null;
  let lastTap: { readonly x: number; readonly y: number; readonly time: number } | null = null;

  const place = (event: PointerEvent): Vec => ({
    x: event.clientX - origin.left,
    y: event.clientY - origin.top,
  });

  const onDown = (event: PointerEvent): void => {
    // Only the main mouse button draws; touch and pen report button 0 as well.
    if (event.button !== 0 || capture.active) {
      return;
    }
    // Stops the browser from also sending this press as a mouse event, which on a touch
    // screen arrives after the release and would take the focus from a label field that a
    // double tap has just opened. The focus is moved by hand instead, so that a field being
    // typed in is still left (and its value confirmed) when drawing starts.
    event.preventDefault();
    const focused = target.ownerDocument.activeElement;
    if (focused instanceof HTMLElement) {
      focused.blur();
    }
    const box = target.getBoundingClientRect();
    origin = { left: box.left, top: box.top };
    const at = place(event);
    capture.begin(event.pointerId, at.x, at.y, event.timeStamp);
    drawing = event.pointerId;
    try {
      // Keeps the stroke going when the pointer leaves the surface.
      target.setPointerCapture(event.pointerId);
    } catch {
      // A pointer that cannot be captured still draws while it is over the surface.
    }
    options.onBegin({ x: at.x, y: at.y, t: 0 });
  };

  const addPoint = (event: PointerEvent): void => {
    const before = capture.lastPoint;
    const at = place(event);
    if (before !== null && capture.move(event.pointerId, at.x, at.y, event.timeStamp)) {
      options.onSegment(before, capture.lastPoint!);
    }
  };

  const onMove = (event: PointerEvent): void => {
    if (event.pointerId !== drawing) {
      return;
    }
    // The browser may bundle several positions into one event; using them all keeps fast
    // strokes smooth. A scripted event has none, so the event itself is used.
    const bundled =
      typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [];
    if (bundled.length === 0) {
      addPoint(event);
    } else {
      bundled.forEach(addPoint);
    }
  };

  const noteTap = (at: Vec, time: number): void => {
    const previous = lastTap;
    if (
      previous !== null &&
      time - previous.time <= DOUBLE_TAP_MS &&
      Math.hypot(at.x - previous.x, at.y - previous.y) <= DOUBLE_TAP_PX
    ) {
      lastTap = null;
      options.onDoubleTap(at);
    } else {
      lastTap = { x: at.x, y: at.y, time };
    }
  };

  const release = (event: PointerEvent): void => {
    try {
      target.releasePointerCapture(event.pointerId);
    } catch {
      // It was never captured, or the browser has already let go of it.
    }
  };

  const onUp = (event: PointerEvent): void => {
    if (event.pointerId !== drawing) {
      return;
    }
    drawing = null;
    const at = place(event);
    const points = capture.end(event.pointerId, at.x, at.y, event.timeStamp);
    release(event);
    if (points === null) {
      noteTap(at, event.timeStamp);
    } else {
      lastTap = null;
    }
    options.onEnd(points);
  };

  const onCancel = (event: PointerEvent): void => {
    if (event.pointerId !== drawing) {
      return;
    }
    drawing = null;
    capture.cancel(event.pointerId);
    release(event);
    lastTap = null;
    options.onEnd(null);
  };

  target.addEventListener('pointerdown', onDown);
  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerup', onUp);
  target.addEventListener('pointercancel', onCancel);

  return () => {
    target.removeEventListener('pointerdown', onDown);
    target.removeEventListener('pointermove', onMove);
    target.removeEventListener('pointerup', onUp);
    target.removeEventListener('pointercancel', onCancel);
  };
}
