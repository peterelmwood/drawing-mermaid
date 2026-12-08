// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { center, type Vec } from '../../../src/core/geometry';
import type { Point } from '../../../src/core/model';
import { MAX_FILE_BYTES, parseSavedResult, serialize } from '../../../src/core/persistence';
import { DOWNLOAD_GRACE_MS, startApp, type App, type AppEnvironment } from '../../../src/ui/app';
import { INK_COLOR } from '../../../src/ui/canvas/renderer';
import { PAUSE_KEY } from '../../../src/ui/io/preferences';
import { GUIDANCE } from '../../../src/ui/messages';
import { byTestId } from '../../../src/ui/panels/toolbar';
import { box, sampleState } from '../../support/builders';
import {
  callsOf,
  drawStroke,
  fakeEnvironment,
  sendPointer,
  settle,
  tap,
  type FakeEnvironment,
} from '../../support/fakes';
import { loadPage } from '../../support/page';
import {
  createRng,
  sketchArrow,
  sketchDiamond,
  sketchRectangle,
  sketchScribble,
} from '../../support/sketch';

// --- What gets drawn ---

/** A hand-drawn rectangle, which the recognizer turns into one node. */
const RECTANGLE: readonly Point[] = sketchRectangle(createRng(1), box(80, 80, 140, 70))[0]!;
/** A zigzag, which the recognizer leaves alone. */
const SCRIBBLE: readonly Point[] = sketchScribble(createRng(1), { x: 500, y: 400 }, 80)[0]!;
/** Another hand-drawn rectangle, well away from the first. */
const SECOND_RECTANGLE: readonly Point[] = sketchRectangle(
  createRng(2),
  box(400, 300, 140, 70),
)[0]!;
/** A rectangle above a diamond, with an arrow from the one to the other. */
const FLOW: readonly (readonly Point[])[] = (() => {
  const rng = createRng(3);
  return [
    ...sketchRectangle(rng, box(80, 80, 140, 70)),
    ...sketchDiamond(rng, box(80, 300, 140, 90)),
    ...sketchArrow(rng, { x: 150, y: 156 }, { x: 150, y: 294 }),
  ];
})();

const ONE_NODE = 'flowchart TD\n    n1["Node 1"]';
const WIDTH = 800;
const HEIGHT = 600;

// --- The messages the user is shown (contracts/ui-contract.md, Messages) ---

const CONFIRM_DISCARD =
  'This drawing has changes that have not been saved. Discard them and continue?';
const UNDID_CONVERSION =
  'Undid the conversion. Your strokes are back and will stay as you drew them.';
const RANGE_MESSAGE = 'Enter a value from 0.5 to 10 seconds.';
const NOT_JSON =
  'This file is not a drawing-mermaid result, or it is damaged. Choose a file that was saved from this app.';
const TOO_LARGE =
  'This file is too large to be a drawing-mermaid result. Choose a file that was saved from this app.';

// --- A running app ---

interface Download {
  readonly fileName: string;
  readonly href: string | null;
}

interface Running {
  readonly app: App;
  readonly fake: FakeEnvironment;
  readonly surface: HTMLElement;
  readonly undo: HTMLButtonElement;
  readonly redo: HTMLButtonElement;
  readonly copy: HTMLButtonElement;
  readonly newDrawing: HTMLButtonElement;
  readonly open: HTMLButtonElement;
  readonly save: HTMLButtonElement;
  readonly unsaved: HTMLElement;
  readonly status: HTMLElement;
  readonly text: HTMLElement;
  readonly preview: HTMLElement;
  readonly pauseField: HTMLInputElement;
  readonly fileInput: HTMLInputElement;
  /** Stands in for the file picker, which a test cannot show. */
  readonly showPicker: ReturnType<typeof vi.fn<() => void>>;
  /** The downloads the page has started. */
  readonly downloads: Download[];
}

const cleanUps: (() => void)[] = [];

afterEach(() => {
  for (const cleanUp of cleanUps.splice(0)) {
    cleanUp();
  }
});

/** Sets the size the browser would report for the drawing surface; jsdom lays nothing out. */
function resizeSurface(surface: HTMLElement, width: number, height: number): void {
  Object.defineProperty(surface, 'clientWidth', { value: width, configurable: true });
  Object.defineProperty(surface, 'clientHeight', { value: height, configurable: true });
}

/**
 * Starts the app on the real page. `prepare` runs before the app starts, for example to put
 * a value into the preference storage.
 */
function start(
  overrides: Partial<AppEnvironment> = {},
  prepare: (fake: FakeEnvironment, page: Document) => void = () => undefined,
): Running {
  const page = loadPage();
  const surface = byTestId(page, 'canvas');
  resizeSurface(surface, WIDTH, HEIGHT);
  const fake = fakeEnvironment(overrides);
  prepare(fake, page);

  const fileInput = byTestId(page, 'open-file', HTMLInputElement);
  const showPicker = vi.fn<() => void>();
  fileInput.click = showPicker;

  const downloads: Download[] = [];
  const onClick = (event: Event): void => {
    if (event.target instanceof HTMLAnchorElement) {
      // The browser would start the download here; jsdom would try to follow the link.
      event.preventDefault();
      downloads.push({
        fileName: event.target.download,
        href: event.target.getAttribute('href'),
      });
    }
  };
  page.addEventListener('click', onClick);

  const app = startApp(fake.environment);
  cleanUps.push(() => {
    app.dispose();
    page.removeEventListener('click', onClick);
  });

  return {
    app,
    fake,
    surface,
    undo: byTestId(page, 'undo', HTMLButtonElement),
    redo: byTestId(page, 'redo', HTMLButtonElement),
    copy: byTestId(page, 'copy', HTMLButtonElement),
    newDrawing: byTestId(page, 'new', HTMLButtonElement),
    open: byTestId(page, 'open', HTMLButtonElement),
    save: byTestId(page, 'save', HTMLButtonElement),
    unsaved: byTestId(page, 'unsaved'),
    status: byTestId(page, 'status'),
    text: byTestId(page, 'mermaid-text'),
    preview: byTestId(page, 'mermaid-preview'),
    pauseField: byTestId(page, 'pause-seconds', HTMLInputElement),
    fileInput,
    showPicker,
    downloads,
  };
}

/** What the canvas says it holds. */
function counts(running: Running): { strokes: string; nodes: string; connections: string } {
  const data = running.surface.dataset;
  return {
    strokes: data.sketchStrokes ?? 'missing',
    nodes: data.nodes ?? 'missing',
    connections: data.connections ?? 'missing',
  };
}

/** Lets the pause after the last stroke pass. */
function pause(running: Running, pauseMs = 1500): void {
  running.fake.timers.fireDelay(pauseMs);
}

/** Draws the rectangle and waits until it has been converted to a node. */
function drawAndConvertRectangle(running: Running): void {
  drawStroke(running.surface, RECTANGLE);
  pause(running);
  expect(counts(running)).toEqual({ strokes: '0', nodes: '1', connections: '0' });
}

interface Modifiers {
  readonly ctrl?: boolean;
  readonly meta?: boolean;
  readonly shift?: boolean;
}

/** Presses a key, with Ctrl held unless said otherwise. */
function press(
  target: EventTarget,
  key: string,
  modifiers: Modifiers = { ctrl: true },
): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    ctrlKey: modifiers.ctrl ?? false,
    metaKey: modifiers.meta ?? false,
    shiftKey: modifiers.shift ?? false,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

function doubleTap(running: Running, at: Vec, time = 10_000): void {
  tap(running.surface, at.x, at.y, time);
  tap(running.surface, at.x, at.y, time + 100);
}

function labelFields(): HTMLInputElement[] {
  return [...document.querySelectorAll<HTMLInputElement>('[data-testid="label-editor"]')];
}

/** Opens the label editor on the element at a place and returns its field. */
function openEditor(running: Running, at: Vec, time?: number): HTMLInputElement {
  doubleTap(running, at, time);
  const fields = labelFields();
  expect(fields).toHaveLength(1);
  return fields[0]!;
}

function enterPause(running: Running, value: string): void {
  running.pauseField.value = value;
  running.pauseField.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Chooses a file in the picker and waits until the app has dealt with it. */
async function chooseFile(running: Running, file: File | null): Promise<void> {
  Object.defineProperty(running.fileInput, 'files', {
    value: file === null ? [] : [file],
    configurable: true,
  });
  running.fileInput.dispatchEvent(new Event('change', { bubbles: true }));
  await settle();
}

function savedFile(name = 'flow.dmd.json'): File {
  return new File([serialize(sampleState())], name, { type: 'application/json' });
}

function leavePage(): Event {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event;
}

// --- Tests ---

describe('startApp', () => {
  describe('on a fresh page', () => {
    it('shows the guidance where the Mermaid text will be', () => {
      const running = start();
      expect(running.text.textContent).toBe(GUIDANCE);
      expect(running.text.dataset.empty).toBe('true');
      expect(running.preview.dataset.state).toBe('empty');
      expect(running.preview.innerHTML.trim()).toBe('');
      expect(running.status.textContent).toBe('');
    });

    it('has nothing to undo, redo or copy, and nothing unsaved', () => {
      const running = start();
      expect(running.undo.disabled).toBe(true);
      expect(running.redo.disabled).toBe(true);
      expect(running.copy.disabled).toBe(true);
      expect(running.unsaved.hidden).toBe(true);
      expect(running.newDrawing.disabled).toBe(false);
      expect(running.open.disabled).toBe(false);
      expect(running.save.disabled).toBe(false);
      expect(running.app.session.dirty).toBe(false);
    });

    it('has an empty canvas and is not drawing', () => {
      const running = start();
      expect(counts(running)).toEqual({ strokes: '0', nodes: '0', connections: '0' });
      expect(running.app.drawing).toBe(false);
      expect(running.app.scheduler.state).toBe('idle');
      expect(running.fake.timers.delays).toEqual([]);
    });

    it('shows the default pause when nothing is stored', () => {
      expect(start().pauseField.value).toBe('1.5');
    });

    it('shows the stored pause', () => {
      const running = start({}, (fake) => fake.stored.set(PAUSE_KEY, '2000'));
      expect(running.pauseField.value).toBe('2.0');
    });

    it('shows the default pause when what is stored is not a valid pause', () => {
      const running = start({}, (fake) => fake.stored.set(PAUSE_KEY, '250'));
      expect(running.pauseField.value).toBe('1.5');
    });

    it('shows the default pause when there is no storage', () => {
      expect(start({ storage: null }).pauseField.value).toBe('1.5');
    });

    it('fits both canvas layers to the surface and the display', () => {
      const running = start();
      for (const name of ['document', 'active'] as const) {
        const canvas = running.surface.querySelector<HTMLCanvasElement>(
          `canvas[data-layer="${name}"]`,
        )!;
        expect([canvas.width, canvas.height]).toEqual([1600, 1200]);
        expect(callsOf(running.fake.layer(name), 'setTransform').map((call) => call.args)).toEqual([
          [2, 0, 0, 2, 0, 0],
        ]);
      }
      expect(callsOf(running.fake.layer('document'), 'clearRect')[0]!.args).toEqual([
        0, 0, 800, 600,
      ]);
    });

    it('rounds the size of the canvases to whole device pixels', () => {
      const running = start({ pixelRatio: () => 1.5 }, (_fake, page) => {
        resizeSurface(byTestId(page, 'canvas'), 801, 601);
      });
      const canvas = running.surface.querySelector<HTMLCanvasElement>('canvas')!;
      // 801 and 601 CSS pixels are 1201.5 and 901.5 device pixels.
      expect([canvas.width, canvas.height]).toEqual([1202, 902]);
      expect(callsOf(running.fake.layer('document'), 'setTransform')[0]!.args).toEqual([
        1.5, 0, 0, 1.5, 0, 0,
      ]);
      expect(callsOf(running.fake.layer('document'), 'clearRect')[0]!.args).toEqual([
        0, 0, 801, 601,
      ]);
    });

    it('watches the drawing surface for changes of size', () => {
      const running = start();
      expect(running.fake.observed).toEqual([running.surface]);
    });

    it.each(['document', 'active'])('refuses a page without the %s layer', (name) => {
      const page = loadPage();
      page.querySelector(`canvas[data-layer="${name}"]`)!.remove();
      expect(() => startApp(fakeEnvironment().environment)).toThrow(
        `the canvas region has no "${name}" layer`,
      );
    });
  });

  describe('drawing', () => {
    it('shows ink under the pointer, piece by piece, while the stroke is drawn', () => {
      const running = start();
      sendPointer(running.surface, 'pointerdown', { x: 100, y: 100, time: 0 });
      expect(running.app.drawing).toBe(true);
      sendPointer(running.surface, 'pointermove', { x: 120, y: 100, time: 10 });
      sendPointer(running.surface, 'pointermove', { x: 140, y: 130, time: 20 });

      const active = running.fake.layer('active');
      const drawn = callsOf(active).filter((call) => call.name !== 'setTransform');
      expect(drawn.map((call) => [call.name, ...call.args])).toEqual([
        ['beginPath'],
        ['moveTo', 100, 100],
        ['lineTo', 120, 100],
        ['stroke'],
        ['beginPath'],
        ['moveTo', 120, 100],
        ['lineTo', 140, 130],
        ['stroke'],
      ]);
      expect(drawn.at(-1)!.state.strokeStyle).toBe(INK_COLOR);
      // Nothing is redrawn on the document layer while the stroke is in progress.
      expect(callsOf(running.fake.layer('document'), 'clearRect')).toHaveLength(2);
    });

    it('moves the finished stroke from the active layer to the drawing', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      expect(running.app.drawing).toBe(false);

      const active = callsOf(running.fake.layer('active'));
      expect(active.at(-1)!.name).toBe('clearRect');
      expect(active.at(-1)!.args).toEqual([0, 0, 800, 600]);

      const document = callsOf(running.fake.layer('document'));
      const lastClear = document.map((call) => call.name).lastIndexOf('clearRect');
      const redrawn = document.slice(lastClear);
      expect(redrawn.filter((call) => call.name === 'lineTo')).toHaveLength(RECTANGLE.length - 1);
      expect(redrawn.at(-1)!.name).toBe('stroke');
      expect(redrawn.at(-1)!.state.strokeStyle).toBe(INK_COLOR);
    });

    it('adds the stroke to the drawing, which now has unsaved changes', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      expect(counts(running)).toEqual({ strokes: '1', nodes: '0', connections: '0' });
      expect(running.unsaved.hidden).toBe(false);
      expect(running.undo.disabled).toBe(false);
      expect(running.redo.disabled).toBe(true);
      expect(running.copy.disabled).toBe(true);
      expect(running.app.session.document.strokes[0]!.points).toEqual(RECTANGLE);
    });

    it('converts nothing before the pause has passed', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      expect(counts(running).nodes).toBe('0');
      expect(running.text.textContent).toBe(GUIDANCE);
      expect(running.status.textContent).toBe('');
      expect(running.app.scheduler.state).toBe('waiting');
    });

    it('adds nothing for a tap', () => {
      const running = start();
      tap(running.surface, 100, 100, 0);
      expect(counts(running).strokes).toBe('0');
      expect(running.undo.disabled).toBe(true);
      expect(running.unsaved.hidden).toBe(true);
      expect(running.fake.timers.pendingDelays).toEqual([]);
      expect(running.app.scheduler.state).toBe('idle');
    });

    it('adds nothing for a stroke that the system cancels, and wipes its ink', () => {
      const running = start();
      sendPointer(running.surface, 'pointerdown', { x: 100, y: 100, time: 0 });
      sendPointer(running.surface, 'pointermove', { x: 200, y: 100, time: 10 });
      sendPointer(running.surface, 'pointercancel', { x: 200, y: 100, time: 20 });
      expect(running.app.drawing).toBe(false);
      expect(counts(running).strokes).toBe('0');
      expect(running.fake.timers.pendingDelays).toEqual([]);
      expect(callsOf(running.fake.layer('active')).at(-1)!.name).toBe('clearRect');
    });
  });

  describe('automatic conversion', () => {
    it('waits for the default pause of 1.5 seconds', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      expect(running.fake.timers.pendingDelays).toEqual([1500]);
    });

    it('waits for the stored pause', () => {
      const running = start({}, (fake) => fake.stored.set(PAUSE_KEY, '2000'));
      drawStroke(running.surface, RECTANGLE);
      expect(running.fake.timers.pendingDelays).toEqual([2000]);
    });

    it('converts the sketch when the pause has passed', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      pause(running);
      expect(counts(running)).toEqual({ strokes: '0', nodes: '1', connections: '0' });
      expect(running.text.textContent).toBe(ONE_NODE);
      expect(running.text.dataset.empty).toBe('false');
      expect(running.copy.disabled).toBe(false);
      expect(running.status.textContent).toBe('Converted 1 shape.');
      expect(running.status.dataset.kind).toBe('info');
      expect(running.app.scheduler.state).toBe('idle');
    });

    it('shows the tidy shape with its placeholder name in place of the ink', () => {
      const running = start();
      const layer = running.fake.layer('document');
      drawStroke(running.surface, RECTANGLE);
      layer.entries.length = 0;
      pause(running);

      const { bounds } = running.app.session.document.nodes[0]!;
      const middle = center(bounds);
      expect(callsOf(layer, 'rect').map((call) => call.args)).toEqual([
        [bounds.x, bounds.y, bounds.width, bounds.height],
      ]);
      expect(callsOf(layer, 'fillText').map((call) => call.args)).toEqual([
        ['Node 1', middle.x, middle.y],
      ]);
      // No sketch ink is left: the only thing stroked is the node's outline.
      expect(callsOf(layer, 'stroke')).toHaveLength(1);
      expect(callsOf(layer, 'lineTo')).toHaveLength(0);
    });

    it('makes the conversion one step to undo', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      pause(running);
      expect(running.app.session.history.undo.map((command) => command.kind)).toEqual([
        'addStroke',
        'convert',
      ]);
    });

    it('converts several shapes and their connection together', () => {
      const running = start();
      FLOW.forEach((points, index) => {
        drawStroke(running.surface, points, { startTime: index * 3000 });
      });
      // Each new stroke put the wait off: only one conversion is due.
      expect(running.fake.timers.pendingDelays).toEqual([1500]);
      pause(running);
      expect(counts(running)).toEqual({ strokes: '0', nodes: '2', connections: '1' });
      expect(running.status.textContent).toBe('Converted 2 shapes and 1 connection.');
      expect(running.text.textContent).toBe(
        'flowchart TD\n    n1["Node 1"]\n    n2{"Node 2"}\n    n1 --> n2',
      );
    });

    it('does not convert while a stroke is in progress, and waits again after it', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      sendPointer(running.surface, 'pointerdown', { x: 500, y: 400, time: 1000 });
      expect(running.fake.timers.pendingDelays).toEqual([]);
      expect(running.app.scheduler.state).toBe('drawing');
      sendPointer(running.surface, 'pointermove', { x: 560, y: 400, time: 1010 });
      sendPointer(running.surface, 'pointerup', { x: 560, y: 400, time: 1020 });
      expect(running.fake.timers.pendingDelays).toEqual([1500]);
      expect(counts(running)).toEqual({ strokes: '2', nodes: '0', connections: '0' });
    });

    it('still converts a stroke that was waiting when a tap came in between', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      tap(running.surface, 500, 400, 1000);
      expect(running.fake.timers.pendingDelays).toEqual([1500]);
      pause(running);
      expect(counts(running).nodes).toBe('1');
    });

    it('changes nothing and says nothing when the pause finds nothing it recognises', () => {
      const running = start();
      drawStroke(running.surface, SCRIBBLE);
      const before = running.app.session.state;
      pause(running);
      expect(counts(running)).toEqual({ strokes: '1', nodes: '0', connections: '0' });
      expect(running.status.textContent).toBe('');
      expect(running.status.hasAttribute('data-kind')).toBe(false);
      expect(running.text.textContent).toBe(GUIDANCE);
      expect(running.copy.disabled).toBe(true);
      expect(running.app.session.state).toBe(before);
      expect(running.app.session.history.undo).toHaveLength(1);
      expect(running.fake.timers.pendingDelays).toEqual([]);
    });
  });

  describe('the pause setting', () => {
    it('applies a new value to the next wait, remembers it and says so', () => {
      const running = start();
      enterPause(running, '3');
      expect(running.pauseField.value).toBe('3.0');
      expect(running.status.textContent).toBe(
        'Your sketch is now converted 3.0 seconds after you stop drawing.',
      );
      expect(running.status.dataset.kind).toBe('info');
      expect([...running.fake.stored]).toEqual([['drawing-mermaid.pauseMs', '3000']]);

      drawStroke(running.surface, RECTANGLE);
      expect(running.fake.timers.pendingDelays).toEqual([3000]);
      pause(running, 3000);
      expect(counts(running).nodes).toBe('1');
    });

    it('is not part of the drawing: changing it leaves nothing unsaved', () => {
      const running = start();
      enterPause(running, '3');
      expect(running.unsaved.hidden).toBe(true);
      expect(running.undo.disabled).toBe(true);
    });

    it('refuses a value out of range, explains the range and keeps the pause', () => {
      const running = start();
      enterPause(running, '0.4');
      expect(running.status.textContent).toBe(RANGE_MESSAGE);
      expect(running.status.dataset.kind).toBe('error');
      expect(running.pauseField.value).toBe('1.5');
      expect(running.fake.stored.size).toBe(0);

      drawStroke(running.surface, RECTANGLE);
      expect(running.fake.timers.pendingDelays).toEqual([1500]);
    });

    it('applies a new value even where it cannot be remembered', () => {
      const running = start({ storage: null });
      enterPause(running, '0.5');
      drawStroke(running.surface, RECTANGLE);
      expect(running.fake.timers.pendingDelays).toEqual([500]);
    });
  });

  describe('the preview', () => {
    it('is asked for 400 ms after the conversion, and shows what was rendered', async () => {
      const running = start();
      drawAndConvertRectangle(running);
      expect(running.fake.renders).toHaveLength(0);
      expect(running.fake.timers.pendingDelays).toEqual([400]);
      expect(running.preview.dataset.state).toBe('pending');

      running.fake.timers.fireDelay(400);
      expect(running.fake.renders.map((request) => request.text)).toEqual([ONE_NODE]);
      running.fake.renders[0]!.resolve('<svg id="diagram"></svg>');
      await settle();
      expect(running.preview.innerHTML).toBe('<svg id="diagram"></svg>');
      expect(running.preview.dataset.state).toBe('ready');
      expect(running.preview.dataset.renderMs).toBe('1');
    });

    it('is not asked for while a stroke is in progress', () => {
      const running = start();
      drawAndConvertRectangle(running);
      sendPointer(running.surface, 'pointerdown', { x: 500, y: 400, time: 5000 });
      expect(running.fake.timers.pendingDelays).toEqual([]);
      sendPointer(running.surface, 'pointermove', { x: 560, y: 400, time: 5010 });
      expect(running.fake.timers.pendingDelays).toEqual([]);
      expect(running.fake.renders).toHaveLength(0);

      sendPointer(running.surface, 'pointerup', { x: 560, y: 400, time: 5020 });
      // The new stroke waits for its pause, and the preview waits with it.
      expect(running.fake.timers.pendingDelays).toEqual([1500]);
    });

    it('waits until the pause has passed, so that it cannot hold up the conversion', () => {
      const running = start();
      drawAndConvertRectangle(running);
      drawStroke(running.surface, SCRIBBLE, { startTime: 5000 });
      expect(running.fake.timers.pendingDelays).toEqual([1500]);
      expect(running.fake.renders).toHaveLength(0);

      // The pause finds nothing new to convert; the preview of what there is is asked for.
      pause(running);
      expect(running.fake.timers.pendingDelays).toEqual([400]);
      running.fake.timers.fireDelay(400);
      expect(running.fake.renders.map((request) => request.text)).toEqual([ONE_NODE]);
    });

    it('is asked for once, with the newest text, when the pause ends in a conversion', () => {
      const running = start();
      drawAndConvertRectangle(running);
      drawStroke(running.surface, SECOND_RECTANGLE, { startTime: 5000 });
      pause(running);
      expect(counts(running).nodes).toBe('2');
      expect(running.fake.timers.pendingDelays).toEqual([400]);
      running.fake.timers.fireDelay(400);
      expect(running.fake.renders.map((request) => request.text)).toEqual([
        running.text.textContent,
      ]);
    });

    it('stops waiting for a conversion that undo has called off', () => {
      const running = start();
      drawAndConvertRectangle(running);
      drawStroke(running.surface, SCRIBBLE, { startTime: 5000 });
      expect(running.fake.timers.pendingDelays).toEqual([1500]);
      running.undo.click();
      // The stroke is gone and no conversion is due; the text is as it was, and is drawn.
      expect(running.fake.timers.pendingDelays).toEqual([400]);
    });

    it('is asked for after a tap when no conversion is waiting', () => {
      const running = start();
      drawAndConvertRectangle(running);
      tap(running.surface, 500, 400, 5000);
      expect(running.fake.timers.pendingDelays).toEqual([400]);
    });

    it('keeps waiting after a tap while a conversion is still due', () => {
      const running = start();
      drawAndConvertRectangle(running);
      drawStroke(running.surface, SCRIBBLE, { startTime: 5000 });
      tap(running.surface, 500, 400, 6000);
      expect(running.fake.timers.pendingDelays).toEqual([1500]);
    });

    it('is asked for when a label changes while nothing else is going on', () => {
      const running = start();
      drawAndConvertRectangle(running);
      running.fake.timers.fireDelay(400);
      const { bounds } = running.app.session.document.nodes[0]!;
      const field = openEditor(running, {
        x: bounds.x + bounds.width / 2,
        y: bounds.y + bounds.height / 2,
      });
      field.value = 'Start';
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(running.text.textContent).toContain('n1["Start"]');
      expect(running.fake.timers.pendingDelays).toEqual([400]);
    });

    it('does not show a render that finishes while a stroke is in progress', async () => {
      const running = start();
      drawAndConvertRectangle(running);
      running.fake.timers.fireDelay(400);
      sendPointer(running.surface, 'pointerdown', { x: 500, y: 400, time: 5000 });
      running.fake.renders[0]!.resolve('<svg id="late"></svg>');
      await settle();
      expect(running.preview.innerHTML.trim()).toBe('');
      expect(running.preview.dataset.state).toBe('pending');

      // A tap ends the stroke; the render is asked for again.
      sendPointer(running.surface, 'pointerup', { x: 500, y: 400, time: 5010 });
      expect(running.fake.timers.pendingDelays).toEqual([400]);
    });

    it('says what can still be done when the diagram cannot be rendered', async () => {
      const running = start();
      drawAndConvertRectangle(running);
      running.fake.timers.fireDelay(400);
      running.fake.renders[0]!.reject();
      await settle();
      expect(running.status.textContent).toBe(
        'The preview could not be drawn. The Mermaid text is still correct and can be copied.',
      );
      expect(running.status.dataset.kind).toBe('error');
      expect(running.preview.dataset.state).toBe('error');
      expect(running.text.textContent).toBe(ONE_NODE);
    });

    it('is emptied when the conversion is undone', async () => {
      const running = start();
      drawAndConvertRectangle(running);
      running.fake.timers.fireDelay(400);
      running.fake.renders[0]!.resolve('<svg id="diagram"></svg>');
      await settle();
      running.undo.click();
      expect(running.preview.innerHTML).toBe('');
      expect(running.preview.dataset.state).toBe('empty');
    });
  });

  describe('undo and redo', () => {
    it('the Undo button takes back the conversion and gives the strokes back', () => {
      const running = start();
      drawAndConvertRectangle(running);
      running.undo.click();
      expect(running.status.textContent).toBe(UNDID_CONVERSION);
      expect(running.status.dataset.kind).toBe('info');
      expect(counts(running)).toEqual({ strokes: '1', nodes: '0', connections: '0' });
      expect(running.text.textContent).toBe(GUIDANCE);
      expect(running.text.dataset.empty).toBe('true');
      expect(running.copy.disabled).toBe(true);
      expect(running.undo.disabled).toBe(false);
      expect(running.redo.disabled).toBe(false);
    });

    it('the Undo button then takes back the stroke', () => {
      const running = start();
      drawAndConvertRectangle(running);
      running.undo.click();
      running.undo.click();
      expect(running.status.textContent).toBe('Undid the stroke.');
      expect(counts(running)).toEqual({ strokes: '0', nodes: '0', connections: '0' });
      expect(running.undo.disabled).toBe(true);
      expect(running.redo.disabled).toBe(false);
    });

    it('the Redo button restores what was undone, step by step', () => {
      const running = start();
      drawAndConvertRectangle(running);
      running.undo.click();
      running.undo.click();

      running.redo.click();
      expect(running.status.textContent).toBe('Redid the stroke.');
      expect(counts(running)).toEqual({ strokes: '1', nodes: '0', connections: '0' });
      expect(running.redo.disabled).toBe(false);

      running.redo.click();
      expect(running.status.textContent).toBe('Redid the conversion.');
      expect(counts(running)).toEqual({ strokes: '0', nodes: '1', connections: '0' });
      expect(running.text.textContent).toBe(ONE_NODE);
      expect(running.copy.disabled).toBe(false);
      expect(running.redo.disabled).toBe(true);
    });

    it.each([
      ['Ctrl+Z', { ctrl: true }],
      ['Cmd+Z', { meta: true }],
    ])('%s undoes', (_name, modifiers) => {
      const running = start();
      drawAndConvertRectangle(running);
      const event = press(window, 'z', modifiers);
      expect(running.status.textContent).toBe(UNDID_CONVERSION);
      expect(counts(running)).toEqual({ strokes: '1', nodes: '0', connections: '0' });
      expect(event.defaultPrevented).toBe(true);
    });

    it.each([
      ['Ctrl+Y', 'y', { ctrl: true }],
      ['Ctrl+Shift+Z', 'Z', { ctrl: true, shift: true }],
      ['Cmd+Shift+Z', 'Z', { meta: true, shift: true }],
    ])('%s redoes', (_name, key, modifiers) => {
      const running = start();
      drawAndConvertRectangle(running);
      running.undo.click();
      const event = press(window, key, modifiers);
      expect(running.status.textContent).toBe('Redid the conversion.');
      expect(counts(running)).toEqual({ strokes: '0', nodes: '1', connections: '0' });
      expect(event.defaultPrevented).toBe(true);
    });

    it('say nothing when there is nothing to undo or redo', () => {
      const running = start();
      press(window, 'z');
      press(window, 'y');
      expect(running.status.textContent).toBe('');
      expect(counts(running)).toEqual({ strokes: '0', nodes: '0', connections: '0' });
    });

    it('undo cancels the conversion that was waiting for the pause', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      drawStroke(running.surface, SCRIBBLE, { startTime: 1000 });
      expect(running.fake.timers.pendingDelays).toEqual([1500]);

      running.undo.click();
      expect(running.fake.timers.pendingDelays).toEqual([]);
      expect(running.app.scheduler.state).toBe('idle');
      expect(counts(running)).toEqual({ strokes: '1', nodes: '0', connections: '0' });
    });

    it('redo does not start a conversion', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      running.undo.click();
      running.redo.click();
      expect(counts(running)).toEqual({ strokes: '1', nodes: '0', connections: '0' });
      expect(running.fake.timers.pendingDelays).toEqual([]);
      expect(running.app.scheduler.state).toBe('idle');
    });
  });

  describe('shortcuts', () => {
    it('are ignored while a label is being typed', () => {
      const running = start();
      drawAndConvertRectangle(running);
      const field = openEditor(running, center(running.app.session.document.nodes[0]!.bounds));

      const undo = press(field, 'z');
      const save = press(field, 's');
      const open = press(window, 'o');
      expect(counts(running).nodes).toBe('1');
      expect(running.status.textContent).toBe('Converted 1 shape.');
      expect(running.fake.createObjectURL).not.toHaveBeenCalled();
      expect(running.showPicker).not.toHaveBeenCalled();
      expect([undo, save, open].map((event) => event.defaultPrevented)).toEqual([
        false,
        false,
        false,
      ]);
      expect(labelFields()).toHaveLength(1);
    });

    it('leave Ctrl+Z and Ctrl+Y to the pause field while it is typed in', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      const undo = press(running.pauseField, 'z');
      expect(counts(running).strokes).toBe('1');
      expect(undo.defaultPrevented).toBe(false);

      running.undo.click();
      const redo = press(running.pauseField, 'y');
      const redoToo = press(running.pauseField, 'Z', { ctrl: true, shift: true });
      expect(counts(running).strokes).toBe('0');
      expect(redo.defaultPrevented).toBe(false);
      expect(redoToo.defaultPrevented).toBe(false);
    });

    it('Ctrl+S saves even from the pause field', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      const event = press(running.pauseField, 's');
      expect(running.downloads).toHaveLength(1);
      expect(running.unsaved.hidden).toBe(true);
      expect(event.defaultPrevented).toBe(true);
    });

    it('Ctrl+S saves and Ctrl+O opens from anywhere else', () => {
      const running = start();
      const save = press(window, 's');
      expect(running.downloads).toHaveLength(1);
      expect(save.defaultPrevented).toBe(true);

      const open = press(running.undo, 'o');
      expect(running.showPicker).toHaveBeenCalledTimes(1);
      expect(open.defaultPrevented).toBe(true);
    });

    it('Cmd+S saves and Cmd+O opens', () => {
      const running = start();
      press(window, 's', { meta: true });
      press(window, 'o', { meta: true });
      expect(running.downloads).toHaveLength(1);
      expect(running.showPicker).toHaveBeenCalledTimes(1);
    });

    it('leave other keys alone', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      const events = [
        press(window, 'a'),
        press(window, 'z', {}),
        press(window, 's', {}),
        press(window, 's', { ctrl: true, shift: true }),
      ];
      expect(events.map((event) => event.defaultPrevented)).toEqual([false, false, false, false]);
      expect(counts(running).strokes).toBe('1');
      expect(running.downloads).toHaveLength(0);
    });
  });

  describe('while a stroke is in progress', () => {
    it('ignores every command that would change or replace the drawing', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      drawStroke(running.surface, SCRIBBLE, { startTime: 1000 });
      running.undo.click();
      expect(running.status.textContent).toBe('Undid the stroke.');
      expect(running.redo.disabled).toBe(false);

      sendPointer(running.surface, 'pointerdown', { x: 300, y: 500, time: 3000 });
      sendPointer(running.surface, 'pointermove', { x: 380, y: 500, time: 3010 });
      const before = running.app.session.state;

      running.undo.click();
      running.redo.click();
      press(window, 'z');
      press(window, 'y');
      running.newDrawing.click();
      running.open.click();
      running.save.click();
      press(window, 's');
      press(window, 'o');

      expect(running.app.session.state).toBe(before);
      expect(counts(running).strokes).toBe('1');
      expect(running.status.textContent).toBe('Undid the stroke.');
      expect(running.fake.confirm).not.toHaveBeenCalled();
      expect(running.showPicker).not.toHaveBeenCalled();
      expect(running.downloads).toHaveLength(0);
      expect(running.unsaved.hidden).toBe(false);
      expect(running.app.drawing).toBe(true);

      // The stroke itself is not disturbed.
      sendPointer(running.surface, 'pointerup', { x: 380, y: 500, time: 3020 });
      expect(counts(running).strokes).toBe('2');
      expect(running.app.session.document.strokes[1]!.points).toEqual([
        { x: 300, y: 500, t: 0 },
        { x: 380, y: 500, t: 10 },
      ]);
    });
  });

  describe('labels', () => {
    it('a double tap on a node opens a field over it, holding its label', () => {
      const running = start();
      drawAndConvertRectangle(running);
      const { bounds } = running.app.session.document.nodes[0]!;
      const middle = center(bounds);
      const field = openEditor(running, middle);

      expect(field.parentElement).toBe(running.surface);
      expect(field.value).toBe('');
      expect(document.activeElement).toBe(field);
      // Centred on the node and as wide as it: the node is wider than the smallest field.
      expect(bounds.width).toBeGreaterThan(140);
      expect(parseFloat(field.style.width)).toBeCloseTo(bounds.width, 6);
      expect(parseFloat(field.style.left)).toBeCloseTo(bounds.x, 6);
      expect(parseFloat(field.style.top)).toBeCloseTo(middle.y - 15, 6);
      expect(field.style.height).toBe('30px');
    });

    it('a single tap opens nothing', () => {
      const running = start();
      drawAndConvertRectangle(running);
      const middle = center(running.app.session.document.nodes[0]!.bounds);
      tap(running.surface, middle.x, middle.y, 10_000);
      expect(labelFields()).toHaveLength(0);
    });

    it('confirming sets the label, in the text and on the canvas, as one step to undo', () => {
      const running = start();
      drawAndConvertRectangle(running);
      const layer = running.fake.layer('document');
      const middle = center(running.app.session.document.nodes[0]!.bounds);
      const field = openEditor(running, middle);
      layer.entries.length = 0;

      field.value = 'Start';
      press(field, 'Enter', {});

      expect(labelFields()).toHaveLength(0);
      expect(running.text.textContent).toBe('flowchart TD\n    n1["Start"]');
      expect(callsOf(layer, 'fillText').map((call) => call.args)).toEqual([
        ['Start', middle.x, middle.y],
      ]);
      expect(running.app.session.history.undo.map((command) => command.kind)).toEqual([
        'addStroke',
        'convert',
        'setLabel',
      ]);

      running.undo.click();
      expect(running.status.textContent).toBe('Undid the label change.');
      expect(running.text.textContent).toBe(ONE_NODE);
      running.redo.click();
      expect(running.status.textContent).toBe('Redid the label change.');
      expect(running.text.textContent).toBe('flowchart TD\n    n1["Start"]');
    });

    it('asks for a new preview when the label changes', () => {
      const running = start();
      drawAndConvertRectangle(running);
      running.fake.timers.fireDelay(400);
      const field = openEditor(running, center(running.app.session.document.nodes[0]!.bounds));
      field.value = 'Start';
      press(field, 'Enter', {});
      expect(running.fake.timers.pendingDelays).toEqual([400]);
      running.fake.timers.fireDelay(400);
      expect(running.fake.renders.at(-1)!.text).toBe('flowchart TD\n    n1["Start"]');
    });

    it('opens with the label the element has now', () => {
      const running = start();
      drawAndConvertRectangle(running);
      const middle = center(running.app.session.document.nodes[0]!.bounds);
      const first = openEditor(running, middle);
      first.value = 'Start';
      press(first, 'Enter', {});

      const second = openEditor(running, middle, 20_000);
      expect(second.value).toBe('Start');
      expect(second.selectionStart).toBe(0);
      expect(second.selectionEnd).toBe(5);
    });

    it('Escape keeps the label as it was', () => {
      const running = start();
      drawAndConvertRectangle(running);
      const before = running.app.session.state;
      const field = openEditor(running, center(running.app.session.document.nodes[0]!.bounds));
      field.value = 'Start';
      press(field, 'Escape', {});
      expect(labelFields()).toHaveLength(0);
      expect(running.app.session.state).toBe(before);
      expect(running.text.textContent).toBe(ONE_NODE);
    });

    it('confirming a label that was not changed makes no step to undo', () => {
      const running = start();
      drawAndConvertRectangle(running);
      const before = running.app.session.state;
      const field = openEditor(running, center(running.app.session.document.nodes[0]!.bounds));
      press(field, 'Enter', {});
      expect(labelFields()).toHaveLength(0);
      expect(running.app.session.state).toBe(before);
    });

    it('pressing elsewhere on the canvas confirms the label', () => {
      const running = start();
      drawAndConvertRectangle(running);
      const field = openEditor(running, center(running.app.session.document.nodes[0]!.bounds));
      field.value = 'Start';
      sendPointer(running.surface, 'pointerdown', { x: 600, y: 500, time: 20_000 });
      expect(labelFields()).toHaveLength(0);
      expect(running.text.textContent).toBe('flowchart TD\n    n1["Start"]');
      expect(running.app.drawing).toBe(true);
    });

    it('pressing inside the field starts no stroke', () => {
      const running = start();
      drawAndConvertRectangle(running);
      const field = openEditor(running, center(running.app.session.document.nodes[0]!.bounds));
      sendPointer(field, 'pointerdown', { x: 150, y: 115, time: 20_000 });
      expect(running.app.drawing).toBe(false);
      expect(labelFields()).toHaveLength(1);
    });

    it('a double tap on a connection opens a field at the middle of its line', () => {
      const running = start();
      FLOW.forEach((points, index) => {
        drawStroke(running.surface, points, { startTime: index * 3000 });
      });
      pause(running);
      const { path } = running.app.session.document.connections[0]!;
      expect(path).toHaveLength(2);
      const middle = { x: (path[0]!.x + path[1]!.x) / 2, y: (path[0]!.y + path[1]!.y) / 2 };

      const field = openEditor(running, middle, 20_000);
      expect(field.value).toBe('');
      expect(field.style.width).toBe('140px');
      expect(parseFloat(field.style.left)).toBeCloseTo(middle.x - 70, 0);
      expect(parseFloat(field.style.top)).toBeCloseTo(middle.y - 15, 0);

      field.value = 'yes';
      press(field, 'Enter', {});
      expect(running.text.textContent).toBe(
        'flowchart TD\n    n1["Node 1"]\n    n2{"Node 2"}\n    n1 -->|"yes"| n2',
      );
    });

    it('a double tap on empty canvas opens nothing', () => {
      const running = start();
      drawAndConvertRectangle(running);
      doubleTap(running, { x: 600, y: 500 });
      expect(labelFields()).toHaveLength(0);
    });

    it('a double tap on sketch ink opens nothing', () => {
      const running = start();
      drawStroke(running.surface, SCRIBBLE);
      pause(running);
      doubleTap(running, SCRIBBLE[0]!);
      doubleTap(running, { x: 500, y: 400 }, 20_000);
      expect(labelFields()).toHaveLength(0);
    });

    it('a new drawing closes the field without labelling anything', () => {
      const running = start();
      drawAndConvertRectangle(running);
      const field = openEditor(running, center(running.app.session.document.nodes[0]!.bounds));
      field.value = 'Start';
      running.newDrawing.click();
      expect(labelFields()).toHaveLength(0);
      expect(counts(running)).toEqual({ strokes: '0', nodes: '0', connections: '0' });
      expect(running.undo.disabled).toBe(true);
      expect(running.unsaved.hidden).toBe(true);
    });
  });

  describe('Copy Mermaid', () => {
    it('writes the Mermaid text to the clipboard and confirms it', async () => {
      const running = start();
      drawAndConvertRectangle(running);
      running.copy.click();
      expect(running.fake.writeText.mock.calls).toEqual([[ONE_NODE]]);
      await settle();
      expect(running.status.textContent).toBe('Mermaid text copied.');
      expect(running.status.dataset.kind).toBe('info');
    });

    it('copies the text as it is now', async () => {
      const running = start();
      drawAndConvertRectangle(running);
      const field = openEditor(running, center(running.app.session.document.nodes[0]!.bounds));
      field.value = 'Start';
      press(field, 'Enter', {});
      running.copy.click();
      await settle();
      expect(running.fake.writeText.mock.calls).toEqual([['flowchart TD\n    n1["Start"]']]);
    });

    it('says what to do instead when the clipboard refuses', async () => {
      const running = start();
      drawAndConvertRectangle(running);
      running.fake.writeText.mockRejectedValueOnce(new Error('no permission'));
      running.copy.click();
      await settle();
      expect(running.status.textContent).toBe(
        'Could not copy. Select the text and copy it manually.',
      );
      expect(running.status.dataset.kind).toBe('error');
    });

    it('says what to do instead when there is no clipboard', async () => {
      const running = start({ clipboard: undefined });
      drawAndConvertRectangle(running);
      running.copy.click();
      await settle();
      expect(running.status.textContent).toBe(
        'Could not copy. Select the text and copy it manually.',
      );
      expect(running.status.dataset.kind).toBe('error');
    });

    it('copies nothing while nothing is converted', async () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      running.copy.click();
      await settle();
      expect(running.fake.writeText).not.toHaveBeenCalled();
      expect(running.status.textContent).toBe('');
    });

    it('copies nothing once the conversion has been undone', async () => {
      const running = start();
      drawAndConvertRectangle(running);
      running.undo.click();
      running.copy.click();
      await settle();
      expect(running.fake.writeText).not.toHaveBeenCalled();
      expect(running.status.textContent).toBe(UNDID_CONVERSION);
    });
  });

  describe('Save', () => {
    it('downloads the drawing and its history as drawing.dmd.json', async () => {
      const running = start();
      drawAndConvertRectangle(running);
      const state = running.app.session.state;
      running.save.click();

      expect(running.downloads).toEqual([{ fileName: 'drawing.dmd.json', href: 'blob:fake/1' }]);
      expect(running.fake.createObjectURL).toHaveBeenCalledTimes(1);
      const blob = running.fake.createObjectURL.mock.calls[0]![0] as Blob;
      const text = await blob.text();
      expect(text).toBe(serialize(state));
      expect(parseSavedResult(text)).toEqual({ ok: true, value: state });
    });

    it('clears the unsaved marker and says so, keeping the history', () => {
      const running = start();
      drawAndConvertRectangle(running);
      const state = running.app.session.state;
      running.save.click();
      expect(running.unsaved.hidden).toBe(true);
      expect(running.app.session.dirty).toBe(false);
      expect(running.status.textContent).toBe('Saved as drawing.dmd.json.');
      expect(running.status.dataset.kind).toBe('info');
      expect(running.app.session.state).toBe(state);
      expect(running.undo.disabled).toBe(false);
      expect(running.text.textContent).toBe(ONE_NODE);
    });

    it('shows the unsaved marker again after the next change', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      running.save.click();
      expect(running.unsaved.hidden).toBe(true);
      running.undo.click();
      expect(running.unsaved.hidden).toBe(false);
    });

    it('withdraws the address of the download only after a moment', () => {
      expect(DOWNLOAD_GRACE_MS).toBe(1000);
      const running = start();
      running.save.click();
      expect(running.fake.revokeObjectURL).not.toHaveBeenCalled();
      expect(running.fake.timers.pendingDelays).toEqual([1000]);
      running.fake.timers.fireDelay(1000);
      expect(running.fake.revokeObjectURL.mock.calls).toEqual([['blob:fake/1']]);
    });

    it('saves an empty drawing too', async () => {
      const running = start();
      running.save.click();
      const blob = running.fake.createObjectURL.mock.calls[0]![0] as Blob;
      expect(parseSavedResult(await blob.text())).toEqual({
        ok: true,
        value: running.app.session.state,
      });
    });
  });

  describe('New', () => {
    it('starts over without asking when nothing is unsaved', () => {
      const running = start();
      running.newDrawing.click();
      expect(running.fake.confirm).not.toHaveBeenCalled();
      expect(running.status.textContent).toBe('Started a new drawing.');
    });

    it('does not ask about a drawing that has just been saved', () => {
      const running = start();
      drawAndConvertRectangle(running);
      running.save.click();
      running.newDrawing.click();
      expect(running.fake.confirm).not.toHaveBeenCalled();
      expect(counts(running)).toEqual({ strokes: '0', nodes: '0', connections: '0' });
    });

    it('asks before unsaved changes are lost, and keeps the drawing when refused', () => {
      const running = start();
      drawAndConvertRectangle(running);
      const before = running.app.session.state;
      running.fake.confirm.mockReturnValue(false);
      running.newDrawing.click();

      expect(running.fake.confirm.mock.calls).toEqual([[CONFIRM_DISCARD]]);
      expect(running.app.session.state).toBe(before);
      expect(counts(running)).toEqual({ strokes: '0', nodes: '1', connections: '0' });
      expect(running.unsaved.hidden).toBe(false);
      expect(running.status.textContent).toBe('Converted 1 shape.');
      expect(running.text.textContent).toBe(ONE_NODE);
    });

    it('starts an empty drawing when the user agrees', () => {
      const running = start();
      drawAndConvertRectangle(running);
      running.newDrawing.click();

      expect(running.fake.confirm.mock.calls).toEqual([[CONFIRM_DISCARD]]);
      expect(counts(running)).toEqual({ strokes: '0', nodes: '0', connections: '0' });
      expect(running.text.textContent).toBe(GUIDANCE);
      expect(running.text.dataset.empty).toBe('true');
      expect(running.unsaved.hidden).toBe(true);
      expect(running.undo.disabled).toBe(true);
      expect(running.redo.disabled).toBe(true);
      expect(running.copy.disabled).toBe(true);
      expect(running.preview.dataset.state).toBe('empty');
      expect(running.status.textContent).toBe('Started a new drawing.');
      expect(running.status.dataset.kind).toBe('info');
    });

    it('cancels the conversion that was waiting for the pause', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      running.newDrawing.click();
      expect(running.fake.timers.pendingDelays).toEqual([]);
      expect(running.app.scheduler.state).toBe('idle');
    });
  });

  describe('Open', () => {
    it('shows the file picker without asking when nothing is unsaved', () => {
      const running = start();
      running.open.click();
      expect(running.fake.confirm).not.toHaveBeenCalled();
      expect(running.showPicker).toHaveBeenCalledTimes(1);
    });

    it('loads the chosen file and says so', async () => {
      const running = start();
      running.open.click();
      await chooseFile(running, savedFile('flow.dmd.json'));

      expect(running.app.session.state).toEqual(sampleState());
      expect(counts(running)).toEqual({ strokes: '1', nodes: '2', connections: '1' });
      expect(running.text.textContent).toBe(
        'flowchart TD\n    n1["Node 1"]\n    n2{"Node 2"}\n    n1 --> n2',
      );
      expect(running.text.dataset.empty).toBe('false');
      expect(running.status.textContent).toBe('Opened flow.dmd.json.');
      expect(running.status.dataset.kind).toBe('info');
      expect(running.unsaved.hidden).toBe(true);
      expect(running.undo.disabled).toBe(false);
      expect(running.redo.disabled).toBe(true);
      expect(running.copy.disabled).toBe(false);
      expect(running.fake.confirm).not.toHaveBeenCalled();
      // The opened diagram gets its preview; opening does not start a conversion.
      expect(running.fake.timers.pendingDelays).toEqual([400]);
    });

    it('asks before unsaved changes are lost, and shows no picker when refused', () => {
      const running = start();
      drawAndConvertRectangle(running);
      running.fake.confirm.mockReturnValue(false);
      running.open.click();
      expect(running.fake.confirm.mock.calls).toEqual([[CONFIRM_DISCARD]]);
      expect(running.showPicker).not.toHaveBeenCalled();
      expect(counts(running)).toEqual({ strokes: '0', nodes: '1', connections: '0' });
      expect(running.unsaved.hidden).toBe(false);
    });

    it('replaces an unsaved drawing once the user has agreed, without asking twice', async () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      running.open.click();
      expect(running.fake.confirm.mock.calls).toEqual([[CONFIRM_DISCARD]]);
      expect(running.showPicker).toHaveBeenCalledTimes(1);

      await chooseFile(running, savedFile());
      expect(running.fake.confirm).toHaveBeenCalledTimes(1);
      expect(counts(running)).toEqual({ strokes: '1', nodes: '2', connections: '1' });
      expect(running.unsaved.hidden).toBe(true);
      // The conversion that the replaced drawing was waiting for is no longer due.
      expect(running.fake.timers.pendingDelays).toEqual([400]);
      expect(running.app.scheduler.state).toBe('idle');
    });

    it('shows why a file was refused and leaves the drawing untouched', async () => {
      const running = start();
      drawAndConvertRectangle(running);
      const before = running.app.session.state;
      running.open.click();
      await chooseFile(running, new File(['Dear diary'], 'diary.txt'));

      expect(running.status.textContent).toBe(NOT_JSON);
      expect(running.status.dataset.kind).toBe('error');
      expect(running.app.session.state).toBe(before);
      expect(counts(running)).toEqual({ strokes: '0', nodes: '1', connections: '0' });
      expect(running.text.textContent).toBe(ONE_NODE);
      expect(running.unsaved.hidden).toBe(false);
      expect(running.undo.disabled).toBe(false);
    });

    it('refuses a file that is too large without reading it', async () => {
      const running = start();
      const text = vi.fn<() => Promise<string>>(() => Promise.resolve(serialize(sampleState())));
      const huge = { name: 'huge.json', size: MAX_FILE_BYTES + 1, text } as unknown as File;
      running.open.click();
      await chooseFile(running, huge);
      expect(running.status.textContent).toBe(TOO_LARGE);
      expect(running.status.dataset.kind).toBe('error');
      expect(text).not.toHaveBeenCalled();
      expect(counts(running)).toEqual({ strokes: '0', nodes: '0', connections: '0' });
    });

    it('asks again when the drawing changed after the user agreed', async () => {
      const running = start();
      running.open.click();
      drawStroke(running.surface, RECTANGLE);
      const before = running.app.session.state;
      running.fake.confirm.mockReturnValue(false);
      await chooseFile(running, savedFile());

      expect(running.fake.confirm.mock.calls).toEqual([[CONFIRM_DISCARD]]);
      expect(running.app.session.state).toBe(before);
      expect(counts(running)).toEqual({ strokes: '1', nodes: '0', connections: '0' });
      expect(running.status.textContent).toBe('');

      running.fake.confirm.mockReturnValue(true);
      await chooseFile(running, savedFile());
      expect(running.fake.confirm).toHaveBeenCalledTimes(2);
      expect(counts(running)).toEqual({ strokes: '1', nodes: '2', connections: '1' });
      expect(running.status.textContent).toBe('Opened flow.dmd.json.');
    });

    describe('when the file is read while a stroke is being drawn', () => {
      /** A file whose content arrives only when `arrive` is called. */
      function slowFile(content: string): { file: File; arrive: () => void } {
        const file = new File([content], 'slow.dmd.json', { type: 'application/json' });
        let arrive = (): void => undefined;
        const text = new Promise<string>((resolve) => {
          arrive = () => {
            resolve(content);
          };
        });
        Object.defineProperty(file, 'text', { value: () => text });
        return { file, arrive };
      }

      it('opens it when the stroke is finished, after asking about the stroke', async () => {
        const running = start();
        const { file, arrive } = slowFile(serialize(sampleState()));
        running.open.click();
        await chooseFile(running, file);

        sendPointer(running.surface, 'pointerdown', { x: 300, y: 500, time: 0 });
        sendPointer(running.surface, 'pointermove', { x: 380, y: 500, time: 10 });
        arrive();
        await settle();
        // Nothing is replaced under the pen.
        expect(running.app.drawing).toBe(true);
        expect(counts(running)).toEqual({ strokes: '0', nodes: '0', connections: '0' });
        expect(running.status.textContent).toBe('');
        expect(running.fake.confirm).not.toHaveBeenCalled();

        sendPointer(running.surface, 'pointerup', { x: 380, y: 500, time: 20 });
        // The stroke is a change the user has not agreed to lose, so they are asked.
        expect(running.fake.confirm.mock.calls).toEqual([[CONFIRM_DISCARD]]);
        expect(counts(running)).toEqual({ strokes: '1', nodes: '2', connections: '1' });
        expect(running.app.session.state).toEqual(sampleState());
        expect(running.status.textContent).toBe('Opened slow.dmd.json.');
        expect(running.unsaved.hidden).toBe(true);
      });

      it('keeps the drawing with the new stroke when the user says no', async () => {
        const running = start();
        const { file, arrive } = slowFile(serialize(sampleState()));
        running.open.click();
        await chooseFile(running, file);
        sendPointer(running.surface, 'pointerdown', { x: 300, y: 500, time: 0 });
        arrive();
        await settle();
        running.fake.confirm.mockReturnValue(false);
        sendPointer(running.surface, 'pointerup', { x: 380, y: 500, time: 20 });

        expect(counts(running)).toEqual({ strokes: '1', nodes: '0', connections: '0' });
        expect(running.unsaved.hidden).toBe(false);
        // The file is not kept waiting for the stroke after that.
        running.fake.confirm.mockClear();
        drawStroke(running.surface, SCRIBBLE, { startTime: 1000 });
        expect(running.fake.confirm).not.toHaveBeenCalled();
        expect(counts(running).strokes).toBe('2');
      });

      it('opens it without asking when the stroke was only a tap', async () => {
        const running = start();
        const { file, arrive } = slowFile(serialize(sampleState()));
        running.open.click();
        await chooseFile(running, file);
        sendPointer(running.surface, 'pointerdown', { x: 300, y: 500, time: 0 });
        arrive();
        await settle();
        sendPointer(running.surface, 'pointerup', { x: 300, y: 500, time: 20 });

        expect(running.fake.confirm).not.toHaveBeenCalled();
        expect(counts(running)).toEqual({ strokes: '1', nodes: '2', connections: '1' });
      });

      it('says why a file was refused once the stroke is finished', async () => {
        const running = start();
        const { file, arrive } = slowFile('not a drawing');
        running.open.click();
        await chooseFile(running, file);
        sendPointer(running.surface, 'pointerdown', { x: 300, y: 500, time: 0 });
        arrive();
        await settle();
        expect(running.status.textContent).toBe('');
        sendPointer(running.surface, 'pointerup', { x: 380, y: 500, time: 20 });

        expect(running.status.dataset.kind).toBe('error');
        expect(running.status.textContent).not.toBe('');
        expect(counts(running)).toEqual({ strokes: '1', nodes: '0', connections: '0' });
      });
    });

    it('does nothing when the picker is closed without a file', async () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      running.open.click();
      await chooseFile(running, null);
      expect(counts(running)).toEqual({ strokes: '1', nodes: '0', connections: '0' });
      expect(running.status.textContent).toBe('');
      expect(running.unsaved.hidden).toBe(false);
    });

    it('opens one file after another', async () => {
      const running = start();
      running.open.click();
      await chooseFile(running, savedFile('first.json'));
      running.open.click();
      await chooseFile(running, savedFile('second.json'));
      expect(running.showPicker).toHaveBeenCalledTimes(2);
      expect(running.fake.confirm).not.toHaveBeenCalled();
      expect(running.status.textContent).toBe('Opened second.json.');
    });
  });

  describe('leaving the page', () => {
    it('is not held up when nothing is unsaved', () => {
      start();
      expect(leavePage().defaultPrevented).toBe(false);
    });

    it('makes the browser ask when there are unsaved changes', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      expect(leavePage().defaultPrevented).toBe(true);
    });

    it('is not held up once the changes are saved', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      running.save.click();
      expect(leavePage().defaultPrevented).toBe(false);
    });
  });

  describe('a change of size', () => {
    it('fits the canvases to the new size and redraws the drawing, losing nothing', () => {
      const running = start();
      drawAndConvertRectangle(running);
      drawStroke(running.surface, SCRIBBLE, { startTime: 5000 });
      const state = running.app.session.state;
      const status = running.status.textContent;
      const timersBefore = running.fake.timers.pendingDelays;
      const documentLayer = running.fake.layer('document');
      const activeLayer = running.fake.layer('active');
      documentLayer.entries.length = 0;
      activeLayer.entries.length = 0;

      resizeSurface(running.surface, 500, 300);
      running.fake.resize();

      for (const name of ['document', 'active']) {
        const canvas = running.surface.querySelector<HTMLCanvasElement>(
          `canvas[data-layer="${name}"]`,
        )!;
        expect([canvas.width, canvas.height]).toEqual([1000, 600]);
      }
      expect(callsOf(activeLayer).map((call) => [call.name, ...call.args])).toEqual([
        ['setTransform', 2, 0, 0, 2, 0, 0],
      ]);
      const redrawn = callsOf(documentLayer);
      expect(redrawn.slice(0, 2).map((call) => [call.name, ...call.args])).toEqual([
        ['setTransform', 2, 0, 0, 2, 0, 0],
        ['clearRect', 0, 0, 500, 300],
      ]);
      // The node and the sketch ink are both drawn again.
      const { bounds } = state.document.nodes[0]!;
      expect(callsOf(documentLayer, 'rect').map((call) => call.args)).toEqual([
        [bounds.x, bounds.y, bounds.width, bounds.height],
      ]);
      expect(callsOf(documentLayer, 'lineTo')).toHaveLength(SCRIBBLE.length - 1);

      expect(running.app.session.state).toBe(state);
      expect(counts(running)).toEqual({ strokes: '1', nodes: '1', connections: '0' });
      expect(running.text.textContent).toBe(ONE_NODE);
      expect(running.status.textContent).toBe(status);
      expect(running.fake.timers.pendingDelays).toEqual(timersBefore);
    });

    it('puts back the ink of a stroke that is in progress', () => {
      const running = start();
      sendPointer(running.surface, 'pointerdown', { x: 100, y: 100, time: 0 });
      sendPointer(running.surface, 'pointermove', { x: 140, y: 100, time: 10 });
      sendPointer(running.surface, 'pointermove', { x: 140, y: 150, time: 20 });
      const activeLayer = running.fake.layer('active');
      activeLayer.entries.length = 0;

      resizeSurface(running.surface, 500, 300);
      running.fake.resize();

      expect(callsOf(activeLayer, 'moveTo').map((call) => call.args)).toEqual([
        [100, 100],
        [140, 100],
      ]);
      expect(callsOf(activeLayer, 'lineTo').map((call) => call.args)).toEqual([
        [140, 100],
        [140, 150],
      ]);
      // The stroke carries on and is finished as usual.
      sendPointer(running.surface, 'pointerup', { x: 180, y: 150, time: 30 });
      expect(running.app.session.document.strokes[0]!.points).toHaveLength(4);
    });

    it('draws no ink on the active layer when no stroke is in progress', () => {
      const running = start();
      drawStroke(running.surface, SCRIBBLE);
      const activeLayer = running.fake.layer('active');
      activeLayer.entries.length = 0;
      running.fake.resize();
      expect(callsOf(activeLayer, 'lineTo')).toHaveLength(0);
    });

    it('keeps the label field inside the smaller canvas when it is opened afterwards', () => {
      const running = start();
      drawAndConvertRectangle(running);
      resizeSurface(running.surface, 150, 100);
      running.fake.resize();
      const field = openEditor(running, center(running.app.session.document.nodes[0]!.bounds));
      // Six pixels in from the right edge and from the bottom: the field is 142 by 30.
      expect(field.style.left).toBe('4px');
      expect(field.style.top).toBe('66px');
      expect(field.style.width).toBe('142px');
    });
  });

  describe('dispose', () => {
    it('stops reacting to keys, pointers, files and leaving the page', async () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      const state = running.app.session.state;
      running.app.dispose();

      const undo = press(window, 'z');
      expect(undo.defaultPrevented).toBe(false);
      expect(running.app.session.state).toBe(state);

      const down = sendPointer(running.surface, 'pointerdown', { x: 300, y: 300, time: 5000 });
      expect(running.app.drawing).toBe(false);
      expect(down.defaultPrevented).toBe(false);
      drawStroke(running.surface, SCRIBBLE, { startTime: 6000 });
      expect(running.app.session.state).toBe(state);

      expect(leavePage().defaultPrevented).toBe(false);

      await chooseFile(running, savedFile());
      expect(running.app.session.state).toBe(state);
      expect(running.status.textContent).toBe('');
    });

    it('stops bringing the page up to date', () => {
      const running = start();
      drawStroke(running.surface, RECTANGLE);
      running.app.dispose();
      running.app.session.reset();
      expect(counts(running).strokes).toBe('1');
      expect(running.unsaved.hidden).toBe(false);
    });
  });

  describe('where canvases cannot be drawn on', () => {
    it('still records strokes, converts them and shows the Mermaid text', () => {
      const running = start({ context: () => null });
      drawStroke(running.surface, RECTANGLE);
      expect(counts(running).strokes).toBe('1');
      pause(running);
      expect(counts(running)).toEqual({ strokes: '0', nodes: '1', connections: '0' });
      expect(running.text.textContent).toBe(ONE_NODE);

      resizeSurface(running.surface, 500, 300);
      running.fake.resize();
      const canvas = running.surface.querySelector<HTMLCanvasElement>('canvas')!;
      expect([canvas.width, canvas.height]).toEqual([1000, 600]);
    });
  });
});
