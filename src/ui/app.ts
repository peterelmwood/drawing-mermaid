import { generateMermaid } from '../core/mermaid';
import { sketchStrokes, type EditState } from '../core/model';
import { serialize } from '../core/persistence';
import {
  ConversionScheduler,
  Session,
  StrokeCapture,
  hitTest,
  secondsFromPauseMs,
  type Timers,
} from '../core/session';
import { LabelEditor } from './canvas/label-editor';
import { editorBox } from './canvas/layout';
import { attachPointerInput } from './canvas/pointer-input';
import {
  clearLayer,
  drawDocument,
  drawInkSegment,
  scaleLayer,
  type DrawingContext,
  type Size,
} from './canvas/renderer';
import { copyText, type ClipboardWriter } from './io/clipboard';
import { FILE_NAME, downloadText, readSavedResult, type ObjectUrls } from './io/files';
import { loadPauseMs, savePauseMs, type PreferenceStorage } from './io/preferences';
import {
  CONFIRM_DISCARD,
  COPY_FAILED,
  COPY_SUCCEEDED,
  NEW_STARTED,
  PREVIEW_FAILED,
  describeConversion,
  describeRedo,
  describeUndo,
  opened,
  pauseSet,
  savedAs,
} from './messages';
import { showMermaidText } from './panels/mermaid-panel';
import { Preview, type RenderDiagram } from './panels/preview';
import { createPauseControl } from './panels/settings-control';
import { createStatus } from './panels/status';
import { byTestId, createToolbar } from './panels/toolbar';
import { isTextField, shortcutFor } from './shortcuts';

/** How long a download's address is kept before it is withdrawn. */
export const DOWNLOAD_GRACE_MS = 1000;

/** Everything the app needs from the browser. Tests pass stand-ins for the parts they control. */
export interface AppEnvironment {
  /** The page, holding the regions and controls of contracts/ui-contract.md. */
  readonly page: Document;
  /** Where key presses and the leave-page event are listened for. */
  readonly view: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  readonly timers: Timers;
  readonly storage: PreferenceStorage | null;
  readonly clipboard: ClipboardWriter | undefined;
  readonly urls: ObjectUrls;
  readonly render: RenderDiagram;
  /** The drawing context of a canvas, or `null` where canvases cannot be drawn on. */
  readonly context: (canvas: HTMLCanvasElement) => DrawingContext | null;
  /** Device pixels per CSS pixel. */
  readonly pixelRatio: () => number;
  /** Calls `onResize` whenever the element changes size. */
  readonly observeResize: (element: HTMLElement, onResize: () => void) => void;
  /** Asks the user a yes-or-no question. */
  readonly confirm: (message: string) => boolean;
  /** The current time in milliseconds. */
  readonly now: () => number;
}

export interface App {
  readonly session: Session;
  readonly scheduler: ConversionScheduler;
  /** Whether a stroke is being drawn right now. */
  readonly drawing: boolean;
  /** Stops listening to the page. */
  dispose(): void;
}

function layerOf(surface: HTMLElement, name: string): HTMLCanvasElement {
  const canvas = surface.querySelector<HTMLCanvasElement>(`canvas[data-layer="${name}"]`);
  if (canvas === null) {
    throw new Error(`the canvas region has no "${name}" layer`);
  }
  return canvas;
}

/**
 * Starts the app on a page: wires drawing, automatic conversion, the Mermaid output, undo
 * and redo, labels, files and the pause setting to one session. All decisions are taken by
 * the core; this only connects it to the page.
 */
export function startApp(environment: AppEnvironment): App {
  const { page, timers } = environment;
  const surface = byTestId(page, 'canvas');
  const documentCanvas = layerOf(surface, 'document');
  const activeCanvas = layerOf(surface, 'active');
  const documentLayer = environment.context(documentCanvas);
  const activeLayer = environment.context(activeCanvas);
  const textPanel = byTestId(page, 'mermaid-text');
  const fileInput = byTestId(page, 'open-file', HTMLInputElement);
  const status = createStatus(byTestId(page, 'status'));

  const session = new Session();
  const capture = new StrokeCapture();
  let size: Size = { width: 0, height: 0 };
  /** The Mermaid text on show; `undefined` until the first refresh. */
  let text: string | null | undefined;

  const preview = new Preview({
    element: byTestId(page, 'mermaid-preview'),
    render: environment.render,
    timers,
    now: environment.now,
    onError: () => {
      status.show(PREVIEW_FAILED, 'error');
    },
  });

  const pause = createPauseControl(byTestId(page, 'pause-seconds', HTMLInputElement), {
    initialMs: loadPauseMs(environment.storage),
    onChange: (pauseMs) => {
      savePauseMs(environment.storage, pauseMs);
      status.show(pauseSet(secondsFromPauseMs(pauseMs)));
    },
    onInvalid: (message) => {
      status.show(message, 'error');
    },
  });

  const scheduler = new ConversionScheduler({
    timers,
    pauseMs: () => pause.pauseMs,
    onPause: () => {
      const command = session.convert();
      if (command !== null) {
        status.show(describeConversion(command));
      }
      releasePreview();
    },
  });

  /**
   * Lets the preview be drawn once the sketch has come to rest: no stroke in progress and no
   * conversion on its way. A render takes long enough to make a stroke stutter or a
   * conversion late, and what it would draw is about to change anyway.
   */
  function releasePreview(): void {
    if (!capture.active && scheduler.state !== 'waiting') {
      preview.release();
    }
  }

  const editor = new LabelEditor({
    host: surface,
    onConfirm: (elementId, typed) => {
      // The element may be gone by now (its conversion undone); then there is nothing to label.
      session.setLabel(elementId, typed);
    },
  });

  // Commands are not taken while a stroke is being drawn: the stroke comes first.
  const busy = (): boolean => capture.active;
  const mayDiscard = (): boolean => !session.dirty || environment.confirm(CONFIRM_DISCARD);
  /** The drawing the user has agreed to replace with a file, if any. */
  let agreedToReplace: EditState | null = null;

  const undo = (): void => {
    if (busy()) {
      return;
    }
    const result = session.undo();
    if (result.ok) {
      status.show(describeUndo(result.value));
    }
  };

  const redo = (): void => {
    if (busy()) {
      return;
    }
    const result = session.redo();
    if (result.ok) {
      status.show(describeRedo(result.value));
    }
  };

  const newDrawing = (): void => {
    if (busy() || !mayDiscard()) {
      return;
    }
    session.reset();
    status.show(NEW_STARTED);
  };

  const open = (): void => {
    if (busy() || !mayDiscard()) {
      return;
    }
    agreedToReplace = session.state;
    // Cleared so that choosing the same file again is still noticed.
    fileInput.value = '';
    fileInput.click();
  };

  /** What is still to be done with a file that was read while a stroke was being drawn. */
  let afterStroke: (() => void) | null = null;

  const openFile = async (file: File): Promise<void> => {
    const result = await readSavedResult(file);
    const finish = (): void => {
      if (!result.ok) {
        status.show(result.error, 'error');
        return;
      }
      // Asked again only if the drawing changed after the user agreed to replace it.
      const changedSince = session.dirty && session.state !== agreedToReplace;
      if (changedSince && !environment.confirm(CONFIRM_DISCARD)) {
        return;
      }
      session.load(result.value);
      status.show(opened(file.name));
    };
    // Reading takes a moment, and a stroke may have been begun meanwhile. The drawing is not
    // replaced under the pen: the file waits until the stroke is finished.
    if (busy()) {
      afterStroke = finish;
    } else {
      finish();
    }
  };

  const save = (): void => {
    if (busy()) {
      return;
    }
    downloadText(
      {
        page,
        urls: environment.urls,
        later: (task) => {
          timers.set(task, DOWNLOAD_GRACE_MS);
        },
      },
      serialize(session.state),
    );
    session.markSaved();
    status.show(savedAs(FILE_NAME));
  };

  const copy = (): void => {
    if (text === null || text === undefined) {
      return;
    }
    void copyText(text, environment.clipboard).then((copied) => {
      if (copied) {
        status.show(COPY_SUCCEEDED);
      } else {
        status.show(COPY_FAILED, 'error');
      }
    });
  };

  const toolbar = createToolbar(page, { undo, redo, newDrawing, open, save, copy });

  const redraw = (): void => {
    if (documentLayer !== null) {
      drawDocument(documentLayer, session.document, size);
    }
  };

  /** Brings the page up to date with the session. */
  const refresh = (): void => {
    const document = session.document;
    redraw();
    const next = generateMermaid(document);
    if (next !== text) {
      text = next;
      showMermaidText(textPanel, next);
      preview.update(next);
    }
    toolbar.update({
      canUndo: session.canUndo,
      canRedo: session.canRedo,
      canCopy: next !== null,
      dirty: session.dirty,
    });
    surface.dataset.sketchStrokes = String(sketchStrokes(document).length);
    surface.dataset.nodes = String(document.nodes.length);
    surface.dataset.connections = String(document.connections.length);
  };

  /**
   * Fits the canvases to the surface. Nothing is lost: the drawing is redrawn from the session
   * and the stroke in progress from what has been captured of it.
   */
  const layout = (): void => {
    const ratio = environment.pixelRatio();
    size = { width: surface.clientWidth, height: surface.clientHeight };
    for (const [canvas, layer] of [
      [documentCanvas, documentLayer],
      [activeCanvas, activeLayer],
    ] as const) {
      canvas.width = Math.round(size.width * ratio);
      canvas.height = Math.round(size.height * ratio);
      if (layer !== null) {
        scaleLayer(layer, ratio);
      }
    }
    redraw();
    // Resizing a canvas wipes it, so the ink of a stroke in progress is put back as well.
    if (activeLayer !== null) {
      const inProgress = capture.pointsSoFar;
      for (let index = 1; index < inProgress.length; index++) {
        drawInkSegment(activeLayer, inProgress[index - 1]!, inProgress[index]!);
      }
    }
  };

  const unsubscribe = session.subscribe((change) => {
    const replacesHistory = change.kind === 'load' || change.kind === 'reset';
    const cancelsConversion = change.kind === 'undo' || change.kind === 'redo' || replacesHistory;
    if (cancelsConversion) {
      // None of these starts a conversion, and whichever was due no longer is (FR-035).
      scheduler.cancel();
    }
    if (replacesHistory) {
      editor.cancel();
    }
    refresh();
    if (cancelsConversion) {
      // With no conversion on its way any more, the preview need not wait for one.
      releasePreview();
    }
  });

  const detachPointer = attachPointerInput({
    target: surface,
    capture,
    onBegin: () => {
      scheduler.strokeBegan();
      preview.hold();
    },
    onSegment: (from, to) => {
      if (activeLayer !== null) {
        drawInkSegment(activeLayer, from, to);
      }
    },
    onEnd: (points) => {
      if (activeLayer !== null) {
        clearLayer(activeLayer, size);
      }
      if (points !== null && session.addStroke(points).ok) {
        scheduler.strokeEnded();
      } else {
        scheduler.strokeDiscarded();
      }
      releasePreview();
      const waiting = afterStroke;
      afterStroke = null;
      waiting?.();
    },
    onDoubleTap: (at) => {
      const hit = hitTest(session.document, at);
      if (hit !== null) {
        editor.open(hit.element.id, hit.element.label, editorBox(hit, session.document, size));
      }
    },
  });

  const onFileChosen = (): void => {
    const file = fileInput.files?.[0];
    if (file !== undefined) {
      void openFile(file);
    }
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const command = shortcutFor(event);
    // While a label is being typed the keyboard belongs to the label.
    if (command === null || editor.isOpen) {
      return;
    }
    // In a text field, Ctrl+Z and Ctrl+Y undo and redo the typing.
    if ((command === 'undo' || command === 'redo') && isTextField(event.target)) {
      return;
    }
    event.preventDefault();
    ({ undo, redo, open, save })[command]();
  };

  const onBeforeUnload = (event: BeforeUnloadEvent): void => {
    if (session.dirty) {
      // Makes the browser ask before the page, and the unsaved drawing with it, is left.
      event.preventDefault();
    }
  };

  fileInput.addEventListener('change', onFileChosen);
  environment.view.addEventListener('keydown', onKeyDown);
  environment.view.addEventListener('beforeunload', onBeforeUnload);
  environment.observeResize(surface, layout);

  layout();
  refresh();

  return {
    session,
    scheduler,
    get drawing() {
      return capture.active;
    },
    dispose() {
      unsubscribe();
      detachPointer();
      fileInput.removeEventListener('change', onFileChosen);
      environment.view.removeEventListener('keydown', onKeyDown);
      environment.view.removeEventListener('beforeunload', onBeforeUnload);
    },
  };
}
