// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PREVIEW_DELAY_MS, Preview } from '../../../src/ui/panels/preview';
import { byTestId } from '../../../src/ui/panels/toolbar';
import { FakeTimers, fakeRender, settle, type RenderRequest } from '../../support/fakes';
import { loadPage } from '../../support/page';

const A = 'flowchart TD\n    n1["A"]';
const B = 'flowchart TD\n    n1["B"]';
const SVG_A = '<svg id="a"></svg>';
const SVG_B = '<svg id="b"></svg>';

let element: HTMLElement;
let timers: FakeTimers;
let requests: RenderRequest[];
let onError: ReturnType<typeof vi.fn<() => void>>;
let time: number;
let preview: Preview;

beforeEach(() => {
  element = byTestId(loadPage(), 'mermaid-preview');
  timers = new FakeTimers();
  const fake = fakeRender();
  requests = fake.requests;
  onError = vi.fn<() => void>();
  time = 0;
  preview = new Preview({ element, render: fake.render, timers, onError, now: () => time });
});

/** Lets the delay pass. */
function elapse(): void {
  timers.fireDelay(PREVIEW_DELAY_MS);
}

/** Shows a diagram: the text arrives, the delay passes and the render succeeds. */
async function show(text: string, svg: string): Promise<void> {
  preview.update(text);
  elapse();
  requests.at(-1)!.resolve(svg);
  await settle();
}

describe('Preview', () => {
  it('waits 400 ms', () => {
    expect(PREVIEW_DELAY_MS).toBe(400);
  });

  it('starts empty, as the page has it', () => {
    expect(element.dataset.state).toBe('empty');
    expect(element.innerHTML).toBe('');
    expect(timers.delays).toEqual([]);
  });

  describe('when the text changes', () => {
    it('renders nothing before the delay has passed', () => {
      preview.update(A);
      expect(requests).toHaveLength(0);
      expect(timers.pendingDelays).toEqual([400]);
      expect(element.dataset.state).toBe('pending');
      expect(element.innerHTML).toBe('');
    });

    it('asks for one render of the text once the delay has passed', () => {
      preview.update(A);
      elapse();
      expect(requests.map((request) => request.text)).toEqual([A]);
      expect(timers.pendingDelays).toEqual([]);
      expect(element.dataset.state).toBe('pending');
    });

    it('shows the rendered diagram and becomes ready', async () => {
      preview.update(A);
      elapse();
      requests[0]!.resolve(SVG_A);
      await settle();
      expect(element.innerHTML).toBe(SVG_A);
      expect(element.querySelector('svg')?.id).toBe('a');
      expect(element.dataset.state).toBe('ready');
      expect(onError).not.toHaveBeenCalled();
    });

    it('reports how long the render took, to the nearest millisecond', async () => {
      time = 1000;
      preview.update(A);
      time = 2000;
      elapse();
      expect(element.dataset.renderMs).toBeUndefined();
      time = 2012.6;
      requests[0]!.resolve(SVG_A);
      await settle();
      expect(element.dataset.renderMs).toBe('13');
    });

    it('restarts the delay when the text changes again before it has passed', () => {
      preview.update(A);
      const [first] = timers.pending;
      preview.update(B);
      expect(timers.cleared).toEqual([first!.handle]);
      expect(timers.pendingDelays).toEqual([400]);
      expect(timers.pending[0]!.handle).not.toBe(first!.handle);
      elapse();
      expect(requests.map((request) => request.text)).toEqual([B]);
    });

    it('does nothing when the text is the one it already has', async () => {
      preview.update(A);
      preview.update(A);
      expect(timers.delays).toEqual([400]);
      expect(timers.cleared).toEqual([]);

      elapse();
      preview.update(A);
      expect(timers.delays).toEqual([400]);
      expect(requests).toHaveLength(1);

      requests[0]!.resolve(SVG_A);
      await settle();
      preview.update(A);
      expect(timers.delays).toEqual([400]);
      expect(requests).toHaveLength(1);
      expect(element.innerHTML).toBe(SVG_A);
      expect(element.dataset.state).toBe('ready');
    });

    it('replaces the diagram on show when new text has been rendered', async () => {
      await show(A, SVG_A);
      preview.update(B);
      expect(element.dataset.state).toBe('pending');
      expect(element.innerHTML).toBe(SVG_A);
      elapse();
      requests[1]!.resolve(SVG_B);
      await settle();
      expect(element.innerHTML).toBe(SVG_B);
      expect(element.dataset.state).toBe('ready');
    });

    it('is ready at once, without a render, when the text goes back to the one on show', async () => {
      await show(A, SVG_A);
      preview.update(B);
      preview.update(A);
      expect(element.dataset.state).toBe('ready');
      expect(timers.pendingDelays).toEqual([]);
      expect(requests).toHaveLength(1);
      expect(element.innerHTML).toBe(SVG_A);
    });
  });

  describe('when there is no text any more', () => {
    it('empties the element and becomes empty', async () => {
      await show(A, SVG_A);
      preview.update(null);
      expect(element.innerHTML).toBe('');
      expect(element.childNodes).toHaveLength(0);
      expect(element.dataset.state).toBe('empty');
      expect(timers.pendingDelays).toEqual([]);
    });

    it('cancels a render that was waiting for the delay', () => {
      preview.update(A);
      preview.update(null);
      expect(timers.pendingDelays).toEqual([]);
      expect(element.dataset.state).toBe('empty');
      expect(requests).toHaveLength(0);
    });

    it('discards a render that was under way', async () => {
      preview.update(A);
      elapse();
      preview.update(null);
      requests[0]!.resolve(SVG_A);
      await settle();
      expect(element.innerHTML).toBe('');
      expect(element.dataset.state).toBe('empty');
    });

    it('renders the same text again when it comes back', async () => {
      await show(A, SVG_A);
      preview.update(null);
      preview.update(A);
      expect(element.dataset.state).toBe('pending');
      elapse();
      requests[1]!.resolve(SVG_A);
      await settle();
      expect(element.innerHTML).toBe(SVG_A);
      expect(element.dataset.state).toBe('ready');
    });
  });

  describe('while a stroke is drawn', () => {
    it('cancels a render that was waiting for the delay', () => {
      preview.update(A);
      const [waiting] = timers.pending;
      preview.hold();
      expect(timers.pendingDelays).toEqual([]);
      expect(timers.cleared).toEqual([waiting!.handle]);
      expect(requests).toHaveLength(0);
    });

    it('starts no render for text that arrives', () => {
      preview.hold();
      preview.update(A);
      expect(timers.delays).toEqual([]);
      expect(requests).toHaveLength(0);
      expect(element.dataset.state).toBe('pending');
    });

    it('asks for the render again when the stroke is over', () => {
      preview.update(A);
      preview.hold();
      preview.release();
      expect(timers.pendingDelays).toEqual([400]);
      expect(requests).toHaveLength(0);
      elapse();
      expect(requests.map((request) => request.text)).toEqual([A]);
    });

    it('renders the latest text when the stroke is over', () => {
      preview.update(A);
      preview.hold();
      preview.update(B);
      preview.release();
      elapse();
      expect(requests.map((request) => request.text)).toEqual([B]);
    });

    it('waits for the last of several strokes', () => {
      preview.update(A);
      preview.hold();
      preview.release();
      preview.hold();
      expect(timers.pendingDelays).toEqual([]);
      preview.release();
      expect(timers.pendingDelays).toEqual([400]);
      elapse();
      expect(requests).toHaveLength(1);
    });

    it('asks for nothing after the stroke when there is no text', () => {
      preview.hold();
      preview.release();
      expect(timers.delays).toEqual([]);
    });

    it('asks for nothing after the stroke when the text is already on show', async () => {
      await show(A, SVG_A);
      preview.hold();
      preview.release();
      expect(timers.delays).toEqual([400]);
      expect(requests).toHaveLength(1);
      expect(element.innerHTML).toBe(SVG_A);
      expect(element.dataset.state).toBe('ready');
    });

    it('discards a render that finishes after the stroke began, and renders again later', async () => {
      preview.update(A);
      elapse();
      preview.hold();
      requests[0]!.resolve(SVG_A);
      await settle();
      expect(element.innerHTML).toBe('');
      expect(element.dataset.state).toBe('pending');
      expect(element.dataset.renderMs).toBeUndefined();

      preview.release();
      elapse();
      expect(requests.map((request) => request.text)).toEqual([A, A]);
      requests[1]!.resolve(SVG_B);
      await settle();
      expect(element.innerHTML).toBe(SVG_B);
      expect(element.dataset.state).toBe('ready');
    });

    it('discards a render that finishes after the stroke is over as well', async () => {
      preview.update(A);
      elapse();
      preview.hold();
      preview.release();
      requests[0]!.resolve(SVG_A);
      await settle();
      expect(element.innerHTML).toBe('');
      expect(element.dataset.state).toBe('pending');
      expect(timers.pendingDelays).toEqual([400]);
    });
  });

  describe('when a render is overtaken by newer text', () => {
    it('discards the old render and shows the new one', async () => {
      preview.update(A);
      elapse();
      preview.update(B);
      requests[0]!.resolve(SVG_A);
      await settle();
      expect(element.innerHTML).toBe('');
      expect(element.dataset.state).toBe('pending');

      elapse();
      expect(requests.map((request) => request.text)).toEqual([A, B]);
      requests[1]!.resolve(SVG_B);
      await settle();
      expect(element.innerHTML).toBe(SVG_B);
      expect(element.dataset.state).toBe('ready');
    });

    it('keeps the new diagram when the old render finishes last', async () => {
      preview.update(A);
      elapse();
      preview.update(B);
      elapse();
      requests[1]!.resolve(SVG_B);
      await settle();
      requests[0]!.resolve(SVG_A);
      await settle();
      expect(element.innerHTML).toBe(SVG_B);
      expect(element.dataset.state).toBe('ready');
    });
  });

  describe('when a render fails', () => {
    it('becomes an error and says so once', async () => {
      preview.update(A);
      elapse();
      requests[0]!.reject();
      await settle();
      expect(element.dataset.state).toBe('error');
      expect(onError).toHaveBeenCalledTimes(1);
      expect(timers.pendingDelays).toEqual([]);
    });

    it('leaves the diagram that was on show', async () => {
      await show(A, SVG_A);
      preview.update(B);
      elapse();
      requests[1]!.reject();
      await settle();
      expect(element.innerHTML).toBe(SVG_A);
      expect(element.dataset.state).toBe('error');
    });

    it('does not try the same text again after later strokes', async () => {
      preview.update(A);
      elapse();
      requests[0]!.reject();
      await settle();

      preview.hold();
      preview.release();
      preview.hold();
      preview.release();
      preview.update(A);
      expect(timers.delays).toEqual([400]);
      expect(requests).toHaveLength(1);
      expect(onError).toHaveBeenCalledTimes(1);
      expect(element.dataset.state).toBe('error');
    });

    it('tries again with new text', async () => {
      preview.update(A);
      elapse();
      requests[0]!.reject();
      await settle();

      preview.update(B);
      expect(element.dataset.state).toBe('pending');
      expect(timers.pendingDelays).toEqual([400]);
      elapse();
      expect(requests.map((request) => request.text)).toEqual([A, B]);
      requests[1]!.resolve(SVG_B);
      await settle();
      expect(element.innerHTML).toBe(SVG_B);
      expect(element.dataset.state).toBe('ready');
      expect(onError).toHaveBeenCalledTimes(1);
    });

    it('tries new text again after a stroke', async () => {
      preview.update(A);
      elapse();
      requests[0]!.reject();
      await settle();

      preview.hold();
      preview.update(B);
      preview.release();
      expect(timers.pendingDelays).toEqual([400]);
      elapse();
      expect(requests.map((request) => request.text)).toEqual([A, B]);
    });

    it('says nothing about a failure that a stroke had already discarded', async () => {
      preview.update(A);
      elapse();
      preview.hold();
      requests[0]!.reject();
      await settle();
      expect(onError).not.toHaveBeenCalled();
      expect(element.dataset.state).toBe('pending');

      // Nothing is known to be wrong with the text, so it is tried again after the stroke.
      preview.release();
      expect(timers.pendingDelays).toEqual([400]);
      elapse();
      expect(requests.map((request) => request.text)).toEqual([A, A]);
    });

    it('says nothing about a failure that newer text had already overtaken', async () => {
      preview.update(A);
      elapse();
      preview.update(B);
      requests[0]!.reject();
      await settle();
      expect(onError).not.toHaveBeenCalled();
      expect(element.dataset.state).toBe('pending');
      expect(timers.pendingDelays).toEqual([400]);
    });
  });
});
