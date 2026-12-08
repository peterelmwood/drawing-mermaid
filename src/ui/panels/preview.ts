import type { Timers } from '../../core/session';

/** Turns Mermaid text into SVG markup. The app passes Mermaid's own renderer; tests pass a fake. */
export type RenderDiagram = (text: string) => Promise<string>;

/** How long after a change the preview is redrawn (research R8, Preview scheduling). */
export const PREVIEW_DELAY_MS = 400;

export type PreviewState = 'empty' | 'pending' | 'ready' | 'error';

export interface PreviewOptions {
  readonly element: HTMLElement;
  readonly render: RenderDiagram;
  readonly timers: Timers;
  /** Called when a diagram could not be drawn. */
  readonly onError: () => void;
  /** The current time in milliseconds; used to report how long a render took. */
  readonly now: () => number;
}

/**
 * The rendered diagram. Rendering is the one costly thing the page does that is outside the
 * app's control, so it is kept away from drawing and from conversion: a render is requested a
 * moment after the text changes, is never started while the preview is held, and a pending
 * one is cancelled when it is held. The app holds the preview from the start of a stroke
 * until the sketch has come to rest (FR-019; plan, Complexity Tracking).
 *
 * `data-state` on the element says where it stands and `data-render-ms` how long the last
 * render took.
 */
export class Preview {
  /** The text the preview should show; `null` for nothing. */
  private wanted: string | null = null;
  /** The text whose render is on show, or `null`. */
  private shown: string | null = null;
  /** The text that could not be drawn, so that it is not tried again and again. */
  private failed: string | null = null;
  private timer: unknown = null;
  private held = false;
  /** Goes up with every request, so a render that has been overtaken can be told apart. */
  private generation = 0;

  constructor(private readonly options: PreviewOptions) {}

  /** The diagram's text changed. */
  update(text: string | null): void {
    if (text === this.wanted) {
      return;
    }
    this.wanted = text;
    this.generation++;
    this.stopTimer();
    if (text === null) {
      this.shown = null;
      this.options.element.replaceChildren();
      this.setState('empty');
      return;
    }
    if (text === this.shown) {
      this.setState('ready');
      return;
    }
    this.setState('pending');
    this.schedule();
  }

  /** Something is going on that a render must not get in the way of: none starts until `release`. */
  hold(): void {
    this.held = true;
    this.stopTimer();
    // Whatever render is running is no longer wanted on screen; it is requested again later.
    this.generation++;
  }

  /** The way is clear again: a render that was put off is requested again. */
  release(): void {
    this.held = false;
    if (this.wanted !== null && this.wanted !== this.shown && this.wanted !== this.failed) {
      this.schedule();
    }
  }

  private schedule(): void {
    this.stopTimer();
    if (this.held) {
      return;
    }
    this.timer = this.options.timers.set(() => {
      this.timer = null;
      void this.renderNow();
    }, PREVIEW_DELAY_MS);
  }

  private async renderNow(): Promise<void> {
    const text = this.wanted;
    if (text === null) {
      return;
    }
    const generation = this.generation;
    const started = this.options.now();
    let svg: string;
    try {
      svg = await this.options.render(text);
    } catch {
      if (generation === this.generation) {
        this.failed = text;
        this.setState('error');
        this.options.onError();
      }
      return;
    }
    if (generation !== this.generation) {
      return;
    }
    const { element } = this.options;
    element.innerHTML = svg;
    element.dataset.renderMs = String(Math.round(this.options.now() - started));
    this.shown = text;
    this.setState('ready');
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      this.options.timers.clear(this.timer);
      this.timer = null;
    }
  }

  private setState(state: PreviewState): void {
    this.options.element.dataset.state = state;
  }
}
