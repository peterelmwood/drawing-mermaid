// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Vec } from '../../../src/core/geometry';
import type { Point } from '../../../src/core/model';
import { StrokeCapture } from '../../../src/core/session';
import {
  DOUBLE_TAP_MS,
  DOUBLE_TAP_PX,
  attachPointerInput,
} from '../../../src/ui/canvas/pointer-input';
import { pointerEvent, type PointerDetails } from '../../support/fakes';

/** Where the drawing surface sits in the page. */
const LEFT = 10;
const TOP = 20;

interface Fixture {
  readonly target: HTMLElement;
  readonly capture: StrokeCapture;
  readonly onBegin: ReturnType<typeof vi.fn<(point: Point) => void>>;
  readonly onSegment: ReturnType<typeof vi.fn<(from: Point, to: Point) => void>>;
  readonly onEnd: ReturnType<typeof vi.fn<(points: readonly Point[] | null) => void>>;
  readonly onDoubleTap: ReturnType<typeof vi.fn<(point: Vec) => void>>;
  readonly setPointerCapture: ReturnType<typeof vi.fn<(pointerId: number) => void>>;
  readonly releasePointerCapture: ReturnType<typeof vi.fn<(pointerId: number) => void>>;
  readonly detach: () => void;
}

let fixture: Fixture;

/** An event at a place given relative to the surface, as the handlers should report it. */
function eventAt(
  type: string,
  x: number,
  y: number,
  time: number,
  rest: Partial<PointerDetails> = {},
): PointerEvent {
  return pointerEvent(type, { x: x + LEFT, y: y + TOP, time, ...rest });
}

function send(
  type: string,
  x: number,
  y: number,
  time: number,
  rest: Partial<PointerDetails> = {},
): PointerEvent {
  const event = eventAt(type, x, y, time, rest);
  fixture.target.dispatchEvent(event);
  return event;
}

function tapAt(x: number, y: number, time: number): void {
  send('pointerdown', x, y, time);
  send('pointerup', x, y, time);
}

beforeEach(() => {
  document.body.replaceChildren();
  const target = document.createElement('div');
  document.body.append(target);
  target.getBoundingClientRect = () =>
    ({
      left: LEFT,
      top: TOP,
      right: LEFT + 400,
      bottom: TOP + 300,
      x: LEFT,
      y: TOP,
      width: 400,
      height: 300,
    }) as DOMRect;
  // jsdom does not capture pointers; the surface is given the two methods a browser has.
  const setPointerCapture = vi.fn<(pointerId: number) => void>();
  const releasePointerCapture = vi.fn<(pointerId: number) => void>();
  target.setPointerCapture = setPointerCapture;
  target.releasePointerCapture = releasePointerCapture;

  const capture = new StrokeCapture();
  const onBegin = vi.fn<(point: Point) => void>();
  const onSegment = vi.fn<(from: Point, to: Point) => void>();
  const onEnd = vi.fn<(points: readonly Point[] | null) => void>();
  const onDoubleTap = vi.fn<(point: Vec) => void>();
  const detach = attachPointerInput({ target, capture, onBegin, onSegment, onEnd, onDoubleTap });
  fixture = {
    target,
    capture,
    onBegin,
    onSegment,
    onEnd,
    onDoubleTap,
    setPointerCapture,
    releasePointerCapture,
    detach,
  };
});

describe('attachPointerInput', () => {
  describe('drawing a stroke', () => {
    it('reports where the stroke began, relative to the surface', () => {
      send('pointerdown', 100, 100, 1000);
      expect(fixture.onBegin).toHaveBeenCalledTimes(1);
      expect(fixture.onBegin).toHaveBeenCalledWith({ x: 100, y: 100, t: 0 });
      expect(fixture.capture.active).toBe(true);
      expect(fixture.onSegment).not.toHaveBeenCalled();
      expect(fixture.onEnd).not.toHaveBeenCalled();
    });

    it('reports one piece for each move that changes the position', () => {
      send('pointerdown', 100, 100, 1000);
      send('pointermove', 110, 100, 1010);
      send('pointermove', 110, 100, 1020);
      send('pointermove', 120, 120, 1030);
      expect(fixture.onSegment.mock.calls).toEqual([
        [
          { x: 100, y: 100, t: 0 },
          { x: 110, y: 100, t: 10 },
        ],
        [
          { x: 110, y: 100, t: 10 },
          { x: 120, y: 120, t: 30 },
        ],
      ]);
    });

    it('reports the points of the finished stroke', () => {
      send('pointerdown', 100, 100, 1000);
      send('pointermove', 110, 100, 1010);
      send('pointermove', 120, 120, 1030);
      send('pointerup', 120, 120, 1040);
      expect(fixture.onEnd).toHaveBeenCalledTimes(1);
      expect(fixture.onEnd).toHaveBeenCalledWith([
        { x: 100, y: 100, t: 0 },
        { x: 110, y: 100, t: 10 },
        { x: 120, y: 120, t: 30 },
      ]);
      expect(fixture.capture.active).toBe(false);
      expect(fixture.onBegin).toHaveBeenCalledTimes(1);
      expect(fixture.onDoubleTap).not.toHaveBeenCalled();
    });

    it('ends the stroke where the pointer was released', () => {
      send('pointerdown', 100, 100, 1000);
      send('pointermove', 110, 100, 1010);
      send('pointerup', 130, 100, 1050);
      expect(fixture.onEnd).toHaveBeenCalledWith([
        { x: 100, y: 100, t: 0 },
        { x: 110, y: 100, t: 10 },
        { x: 130, y: 100, t: 50 },
      ]);
    });

    it('measures each stroke from where the surface is at the time', () => {
      send('pointerdown', 100, 100, 1000);
      send('pointermove', 110, 100, 1010);
      send('pointerup', 110, 100, 1020);
      expect(fixture.onEnd).toHaveBeenCalledWith([
        { x: 100, y: 100, t: 0 },
        { x: 110, y: 100, t: 10 },
      ]);

      // The page is scrolled, which moves the surface; the next stroke is measured from there.
      fixture.target.getBoundingClientRect = () => ({ left: 500, top: 500 }) as DOMRect;
      fixture.target.dispatchEvent(pointerEvent('pointerdown', { x: 507, y: 509, time: 2000 }));
      fixture.target.dispatchEvent(pointerEvent('pointermove', { x: 517, y: 529, time: 2010 }));
      expect(fixture.onBegin).toHaveBeenLastCalledWith({ x: 7, y: 9, t: 0 });
      expect(fixture.onSegment).toHaveBeenLastCalledWith(
        { x: 7, y: 9, t: 0 },
        { x: 17, y: 29, t: 10 },
      );
    });

    it('ignores moves when no stroke is in progress', () => {
      send('pointermove', 110, 100, 1010);
      send('pointerup', 110, 100, 1020);
      send('pointercancel', 110, 100, 1030);
      expect(fixture.onBegin).not.toHaveBeenCalled();
      expect(fixture.onSegment).not.toHaveBeenCalled();
      expect(fixture.onEnd).not.toHaveBeenCalled();
    });

    it('draws stroke after stroke', () => {
      send('pointerdown', 100, 100, 1000);
      send('pointermove', 150, 100, 1010);
      send('pointerup', 150, 100, 1020);
      send('pointerdown', 200, 200, 2000, { pointerId: 2 });
      send('pointermove', 200, 250, 2010, { pointerId: 2 });
      send('pointerup', 200, 250, 2020, { pointerId: 2 });
      expect(fixture.onBegin).toHaveBeenCalledTimes(2);
      expect(fixture.onEnd.mock.calls).toEqual([
        [
          [
            { x: 100, y: 100, t: 0 },
            { x: 150, y: 100, t: 10 },
          ],
        ],
        [
          [
            { x: 200, y: 200, t: 0 },
            { x: 200, y: 250, t: 10 },
          ],
        ],
      ]);
    });
  });

  describe('a tap', () => {
    it('ends with nothing', () => {
      send('pointerdown', 100, 100, 1000);
      send('pointerup', 100, 100, 1050);
      expect(fixture.onBegin).toHaveBeenCalledTimes(1);
      expect(fixture.onSegment).not.toHaveBeenCalled();
      expect(fixture.onEnd).toHaveBeenCalledTimes(1);
      expect(fixture.onEnd).toHaveBeenCalledWith(null);
      expect(fixture.capture.active).toBe(false);
    });
  });

  describe('buttons and pointers', () => {
    it.each([1, 2])('ignores mouse button %i', (button) => {
      const down = send('pointerdown', 100, 100, 1000, { button });
      send('pointermove', 150, 100, 1010);
      send('pointerup', 150, 100, 1020, { button });
      expect(fixture.onBegin).not.toHaveBeenCalled();
      expect(fixture.onSegment).not.toHaveBeenCalled();
      expect(fixture.onEnd).not.toHaveBeenCalled();
      expect(fixture.capture.active).toBe(false);
      expect(down.defaultPrevented).toBe(false);
      expect(fixture.setPointerCapture).not.toHaveBeenCalled();
    });

    it('ignores a second pointer while a stroke is in progress', () => {
      send('pointerdown', 100, 100, 1000, { pointerId: 1 });
      send('pointerdown', 300, 300, 1005, { pointerId: 2 });
      send('pointermove', 310, 300, 1010, { pointerId: 2 });
      expect(fixture.onBegin).toHaveBeenCalledTimes(1);
      expect(fixture.onSegment).not.toHaveBeenCalled();
      expect(fixture.setPointerCapture.mock.calls).toEqual([[1]]);

      send('pointerup', 310, 300, 1015, { pointerId: 2 });
      send('pointercancel', 310, 300, 1016, { pointerId: 2 });
      expect(fixture.onEnd).not.toHaveBeenCalled();
      expect(fixture.capture.active).toBe(true);
      expect(fixture.releasePointerCapture).not.toHaveBeenCalled();

      send('pointermove', 150, 100, 1020, { pointerId: 1 });
      send('pointerup', 150, 100, 1030, { pointerId: 1 });
      expect(fixture.onEnd.mock.calls).toEqual([
        [
          [
            { x: 100, y: 100, t: 0 },
            { x: 150, y: 100, t: 20 },
          ],
        ],
      ]);
    });

    it('holds on to the pointer that draws and lets go of it at the end', () => {
      send('pointerdown', 100, 100, 1000, { pointerId: 7 });
      expect(fixture.setPointerCapture.mock.calls).toEqual([[7]]);
      expect(fixture.releasePointerCapture).not.toHaveBeenCalled();
      send('pointermove', 150, 100, 1010, { pointerId: 7 });
      send('pointerup', 150, 100, 1020, { pointerId: 7 });
      expect(fixture.releasePointerCapture.mock.calls).toEqual([[7]]);
    });

    it('keeps drawing when the pointer cannot be captured', () => {
      fixture.setPointerCapture.mockImplementation(() => {
        throw new Error('the pointer is not active');
      });
      fixture.releasePointerCapture.mockImplementation(() => {
        throw new Error('the pointer was never captured');
      });
      send('pointerdown', 100, 100, 1000);
      send('pointermove', 150, 100, 1010);
      send('pointerup', 150, 100, 1020);
      expect(fixture.onBegin).toHaveBeenCalledWith({ x: 100, y: 100, t: 0 });
      expect(fixture.onSegment).toHaveBeenCalledTimes(1);
      expect(fixture.onEnd.mock.calls).toEqual([
        [
          [
            { x: 100, y: 100, t: 0 },
            { x: 150, y: 100, t: 10 },
          ],
        ],
      ]);
    });

    it('reports a cancelled stroke as nothing, even when the pointer cannot be let go', () => {
      fixture.releasePointerCapture.mockImplementation(() => {
        throw new Error('the pointer was never captured');
      });
      send('pointerdown', 100, 100, 1000);
      send('pointercancel', 100, 100, 1010);
      expect(fixture.onEnd.mock.calls).toEqual([[null]]);
    });
  });

  describe('a cancelled stroke', () => {
    it('ends with nothing, however far it went', () => {
      send('pointerdown', 100, 100, 1000);
      send('pointermove', 200, 100, 1010);
      send('pointercancel', 200, 100, 1020);
      expect(fixture.onEnd).toHaveBeenCalledTimes(1);
      expect(fixture.onEnd).toHaveBeenCalledWith(null);
      expect(fixture.capture.active).toBe(false);
      expect(fixture.releasePointerCapture.mock.calls).toEqual([[1]]);
    });

    it('is over: what the pointer does next belongs to no stroke', () => {
      send('pointerdown', 100, 100, 1000);
      send('pointercancel', 100, 100, 1010);
      send('pointermove', 200, 100, 1020);
      send('pointerup', 200, 100, 1030);
      expect(fixture.onSegment).not.toHaveBeenCalled();
      expect(fixture.onEnd).toHaveBeenCalledTimes(1);
    });

    it('leaves the surface ready for the next stroke', () => {
      send('pointerdown', 100, 100, 1000);
      send('pointercancel', 100, 100, 1010);
      send('pointerdown', 50, 50, 2000);
      expect(fixture.onBegin).toHaveBeenCalledTimes(2);
      expect(fixture.onBegin).toHaveBeenLastCalledWith({ x: 50, y: 50, t: 0 });
    });
  });

  describe('bundled moves', () => {
    it('uses every position the browser bundled into one event', () => {
      send('pointerdown', 100, 100, 1000);
      send('pointermove', 999, 999, 1030, {
        coalesced: [
          eventAt('pointermove', 110, 100, 1010),
          eventAt('pointermove', 120, 110, 1020),
          eventAt('pointermove', 130, 130, 1030),
        ],
      });
      expect(fixture.onSegment.mock.calls).toEqual([
        [
          { x: 100, y: 100, t: 0 },
          { x: 110, y: 100, t: 10 },
        ],
        [
          { x: 110, y: 100, t: 10 },
          { x: 120, y: 110, t: 20 },
        ],
        [
          { x: 120, y: 110, t: 20 },
          { x: 130, y: 130, t: 30 },
        ],
      ]);
    });

    it('uses the event itself when nothing is bundled into it', () => {
      send('pointerdown', 100, 100, 1000);
      const move = eventAt('pointermove', 140, 100, 1010);
      expect(move.getCoalescedEvents()).toEqual([]);
      fixture.target.dispatchEvent(move);
      expect(fixture.onSegment).toHaveBeenCalledTimes(1);
      expect(fixture.onSegment).toHaveBeenCalledWith(
        { x: 100, y: 100, t: 0 },
        { x: 140, y: 100, t: 10 },
      );
    });

    it('uses the event itself in a browser that cannot bundle', () => {
      send('pointerdown', 100, 100, 1000);
      const move = eventAt('pointermove', 140, 100, 1010);
      Object.defineProperty(move, 'getCoalescedEvents', { value: undefined });
      fixture.target.dispatchEvent(move);
      expect(fixture.onSegment).toHaveBeenCalledTimes(1);
    });
  });

  describe('pressing', () => {
    it('is kept from also arriving as a mouse press', () => {
      expect(send('pointerdown', 100, 100, 1000).defaultPrevented).toBe(true);
    });

    it('takes the focus from the field that had it', () => {
      const field = document.createElement('input');
      document.body.append(field);
      field.focus();
      const blurred = vi.fn();
      field.addEventListener('blur', blurred);
      expect(document.activeElement).toBe(field);

      send('pointerdown', 100, 100, 1000);
      expect(blurred).toHaveBeenCalledTimes(1);
      expect(document.activeElement).not.toBe(field);
    });

    it('leaves moves and releases to the browser', () => {
      send('pointerdown', 100, 100, 1000);
      expect(send('pointermove', 150, 100, 1010).defaultPrevented).toBe(false);
      expect(send('pointerup', 150, 100, 1020).defaultPrevented).toBe(false);
    });
  });

  describe('a double tap', () => {
    it('counts taps no further apart than 450 ms and 24 px', () => {
      expect(DOUBLE_TAP_MS).toBe(450);
      expect(DOUBLE_TAP_PX).toBe(24);
    });

    it('is reported once, with the place of the second tap', () => {
      tapAt(50, 50, 1000);
      expect(fixture.onDoubleTap).not.toHaveBeenCalled();
      tapAt(60, 58, 1200);
      expect(fixture.onDoubleTap).toHaveBeenCalledTimes(1);
      expect(fixture.onDoubleTap).toHaveBeenCalledWith({ x: 60, y: 58 });
      // Both taps are still reported as strokes that left nothing behind.
      expect(fixture.onEnd.mock.calls).toEqual([[null], [null]]);
    });

    it('is reported for taps exactly 450 ms apart', () => {
      tapAt(50, 50, 1000);
      tapAt(50, 50, 1450);
      expect(fixture.onDoubleTap).toHaveBeenCalledTimes(1);
    });

    it('is not reported for taps 451 ms apart', () => {
      tapAt(50, 50, 1000);
      tapAt(50, 50, 1451);
      expect(fixture.onDoubleTap).not.toHaveBeenCalled();
    });

    it('is timed from release to release', () => {
      send('pointerdown', 50, 50, 1000);
      send('pointerup', 50, 50, 1300);
      send('pointerdown', 50, 50, 1400);
      send('pointerup', 50, 50, 1750);
      expect(fixture.onDoubleTap).toHaveBeenCalledTimes(1);
    });

    it('is reported for taps exactly 24 px apart', () => {
      tapAt(50, 50, 1000);
      tapAt(74, 50, 1100);
      expect(fixture.onDoubleTap).toHaveBeenCalledWith({ x: 74, y: 50 });
    });

    it('is not reported for taps 25 px apart', () => {
      tapAt(50, 50, 1000);
      tapAt(50, 75, 1100);
      expect(fixture.onDoubleTap).not.toHaveBeenCalled();
    });

    it('measures the distance in a straight line', () => {
      // 20 across and 20 down is about 28 px away, though neither is more than 24.
      tapAt(50, 50, 1000);
      tapAt(70, 70, 1100);
      expect(fixture.onDoubleTap).not.toHaveBeenCalled();
    });

    it('does not fire again for a third tap', () => {
      tapAt(50, 50, 1000);
      tapAt(50, 50, 1100);
      tapAt(50, 50, 1200);
      expect(fixture.onDoubleTap).toHaveBeenCalledTimes(1);
    });

    it('fires again for a fourth tap, which makes a second pair', () => {
      tapAt(50, 50, 1000);
      tapAt(50, 50, 1100);
      tapAt(50, 50, 1200);
      tapAt(50, 50, 1300);
      expect(fixture.onDoubleTap).toHaveBeenCalledTimes(2);
    });

    it('takes a tap that came too late as the first of a new pair', () => {
      tapAt(50, 50, 1000);
      tapAt(50, 50, 2000);
      expect(fixture.onDoubleTap).not.toHaveBeenCalled();
      tapAt(50, 50, 2100);
      expect(fixture.onDoubleTap).toHaveBeenCalledTimes(1);
    });

    it('takes a tap that was too far away as the first of a new pair', () => {
      tapAt(50, 50, 1000);
      tapAt(200, 200, 1100);
      expect(fixture.onDoubleTap).not.toHaveBeenCalled();
      tapAt(205, 200, 1200);
      expect(fixture.onDoubleTap).toHaveBeenCalledTimes(1);
      expect(fixture.onDoubleTap).toHaveBeenCalledWith({ x: 205, y: 200 });
    });

    it('is not made of two taps with a drawn stroke between them', () => {
      tapAt(50, 50, 1000);
      send('pointerdown', 50, 50, 1050);
      send('pointermove', 90, 50, 1060);
      send('pointerup', 50, 50, 1100);
      tapAt(50, 50, 1200);
      expect(fixture.onDoubleTap).not.toHaveBeenCalled();
    });

    it('is not made of two taps with a cancelled press between them', () => {
      tapAt(50, 50, 1000);
      send('pointerdown', 50, 50, 1050);
      send('pointercancel', 50, 50, 1060);
      tapAt(50, 50, 1200);
      expect(fixture.onDoubleTap).not.toHaveBeenCalled();
    });

    it('is not made of a drawn stroke and a tap', () => {
      send('pointerdown', 50, 50, 1000);
      send('pointermove', 90, 50, 1010);
      send('pointerup', 50, 50, 1020);
      tapAt(50, 50, 1100);
      expect(fixture.onDoubleTap).not.toHaveBeenCalled();
    });
  });

  describe('detaching', () => {
    it('stops every kind of event from being heard', () => {
      send('pointerdown', 100, 100, 1000);
      fixture.detach();
      send('pointermove', 150, 100, 1010);
      send('pointerup', 150, 100, 1020);
      send('pointercancel', 150, 100, 1030);
      expect(fixture.onSegment).not.toHaveBeenCalled();
      expect(fixture.onEnd).not.toHaveBeenCalled();
    });

    it('stops presses from beginning strokes', () => {
      fixture.detach();
      const down = send('pointerdown', 100, 100, 1000);
      expect(fixture.onBegin).not.toHaveBeenCalled();
      expect(fixture.capture.active).toBe(false);
      expect(down.defaultPrevented).toBe(false);
    });
  });
});
