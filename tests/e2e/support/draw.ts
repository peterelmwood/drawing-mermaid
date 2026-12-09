// Drawing on the app's canvas with a real pointer, for the end-to-end specs.
//
// Positions are in canvas coordinates: CSS pixels from the canvas's top-left corner. The
// shapes come from the same sketch generators as the unit tests, drawn with a steady hand so
// that every browser sees the same strokes.

import { expect, type Locator, type Page } from '@playwright/test';
import type { Bounds, Vec } from '../../../src/core/geometry';
import {
  createRng,
  sketchArrow,
  sketchDiamond,
  sketchEllipse,
  sketchHead,
  sketchHexagon,
  sketchLine,
  sketchPolygon,
  sketchRectangle,
  sketchRounded,
  sketchScribble,
  type ArrowOptions,
  type HandOptions,
  type RawStroke,
} from '../../support/sketch';

/** No wobble, and few enough points that a stroke is drawn in a fraction of the pause. */
const HAND = { jitter: 0, spacing: 12 };
const rng = createRng(1);

export const box = (x: number, y: number, width: number, height: number): Bounds => ({
  x,
  y,
  width,
  height,
});

/**
 * A rectangle. `more` can turn it about its middle (`tilt`, in degrees) or have one of its
 * strokes drawn a second time (`retrace`).
 */
export const rectangle = (bounds: Bounds, strokes = 1, more: HandOptions = {}): RawStroke[] =>
  sketchRectangle(rng, bounds, { ...HAND, strokes, ...more });
export const ellipse = (bounds: Bounds): RawStroke[] => sketchEllipse(rng, bounds, HAND);
export const diamond = (bounds: Bounds): RawStroke[] => sketchDiamond(rng, bounds, HAND);
export const rounded = (bounds: Bounds): RawStroke[] =>
  sketchRounded(rng, bounds, Math.min(bounds.width, bounds.height) / 4, { ...HAND, spacing: 6 });
/** A hexagon with points to the left and right that fills the box. */
export const hexagon = (bounds: Bounds, strokes = 1): RawStroke[] =>
  sketchHexagon(rng, bounds, { ...HAND, strokes });
/** A regular polygon with a corner at the top, in one stroke. */
export const polygon = (sides: number, center: Vec, radius: number): RawStroke[] =>
  sketchPolygon(
    rng,
    Array.from({ length: sides }, (_, i) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * i) / sides;
      return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
    }),
    HAND,
  );
export const line = (from: Vec, to: Vec): RawStroke[] => sketchLine(rng, from, to, HAND);
export const arrow = (from: Vec, to: Vec, options: ArrowOptions = {}): RawStroke[] =>
  sketchArrow(rng, from, to, { ...HAND, spacing: 6, ...options });
/** An arrowhead on its own: a V with its point at `tip`, on a line that comes from `towards`. */
export const arrowhead = (tip: Vec, towards: Vec): RawStroke[] =>
  sketchHead(rng, tip, towards, { ...HAND, spacing: 6 });
export const scribble = (center: Vec, size = 60): RawStroke[] =>
  sketchScribble(rng, center, size, HAND);

/** The middle of a box. */
export const middle = (bounds: Bounds): Vec => ({
  x: bounds.x + bounds.width / 2,
  y: bounds.y + bounds.height / 2,
});

/** The middle of a box's right, left, top or bottom side, a little inside it. */
export const side = (bounds: Bounds, which: 'right' | 'left' | 'top' | 'bottom'): Vec => {
  const at = middle(bounds);
  switch (which) {
    case 'right':
      return { x: bounds.x + bounds.width - 2, y: at.y };
    case 'left':
      return { x: bounds.x + 2, y: at.y };
    case 'top':
      return { x: at.x, y: bounds.y + 2 };
    case 'bottom':
      return { x: at.x, y: bounds.y + bounds.height - 2 };
  }
};

/**
 * The pause the specs set before conversion, in seconds. Shorter than the app's default so
 * that specs run quickly, and long enough that a hiccup between two strokes of a busy browser
 * is not taken for the pen having stopped.
 */
export const PAUSE_SECONDS = 1;

export interface OpenOptions {
  /**
   * The pause before conversion, in seconds. `null` leaves the app's own setting. Default
   * `PAUSE_SECONDS`.
   */
  readonly pauseSeconds?: number | null;
}

/** What the canvas says it holds. */
export interface Holding {
  readonly nodes: number;
  readonly connections: number;
  /** Strokes that are still sketch. */
  readonly sketch: number;
}

/** The app in a page, with its regions and the things a person does with it. */
export class Sketchpad {
  readonly canvas: Locator;
  readonly text: Locator;
  readonly preview: Locator;
  readonly status: Locator;
  readonly pause: Locator;
  readonly unsaved: Locator;
  readonly labelEditor: Locator;

  private constructor(readonly page: Page) {
    this.canvas = page.getByTestId('canvas');
    this.text = page.getByTestId('mermaid-text');
    this.preview = page.getByTestId('mermaid-preview');
    this.status = page.getByTestId('status');
    this.pause = page.getByTestId('pause-seconds');
    this.unsaved = page.getByTestId('unsaved');
    this.labelEditor = page.getByTestId('label-editor');
  }

  /** Loads the app and, unless told otherwise, shortens the pause so that specs run quickly. */
  static async open(page: Page, options: OpenOptions = {}): Promise<Sketchpad> {
    const pad = new Sketchpad(page);
    await page.goto('/');
    await expect(pad.canvas).toHaveAttribute('data-nodes', '0');
    const pauseSeconds = options.pauseSeconds === undefined ? PAUSE_SECONDS : options.pauseSeconds;
    if (pauseSeconds !== null) {
      await pad.setPause(String(pauseSeconds));
    }
    return pad;
  }

  button(name: 'undo' | 'redo' | 'new' | 'open' | 'save' | 'copy'): Locator {
    return this.page.getByTestId(name);
  }

  /** Types a pause duration and applies it. */
  async setPause(seconds: string): Promise<void> {
    await this.pause.fill(seconds);
    await this.pause.press('Tab');
  }

  private async origin(): Promise<Vec> {
    const bounds = await this.canvas.boundingBox();
    if (bounds === null) {
      throw new Error('the canvas is not on the page');
    }
    return { x: bounds.x, y: bounds.y };
  }

  /** Presses at the first point and moves through all but the last, leaving the pointer down. */
  async beginStroke(stroke: RawStroke): Promise<void> {
    const origin = await this.origin();
    const [first, ...rest] = stroke;
    await this.page.mouse.move(origin.x + first!.x, origin.y + first!.y);
    await this.page.mouse.down();
    for (const point of rest.slice(0, -1)) {
      await this.page.mouse.move(origin.x + point.x, origin.y + point.y);
    }
  }

  /** Moves to the last point of the stroke and lifts the pointer. */
  async endStroke(stroke: RawStroke): Promise<void> {
    const origin = await this.origin();
    const last = stroke[stroke.length - 1]!;
    await this.page.mouse.move(origin.x + last.x, origin.y + last.y);
    await this.page.mouse.up();
  }

  /** Draws the strokes one after another, without pausing between them. */
  async draw(...groups: readonly RawStroke[][]): Promise<void> {
    for (const stroke of groups.flat()) {
      await this.beginStroke(stroke);
      await this.endStroke(stroke);
    }
  }

  /** Waits until the pause set by `open` has certainly passed since the last stroke. */
  async pausePasses(): Promise<void> {
    await this.page.waitForTimeout(PAUSE_SECONDS * 1000 + 700);
  }

  /**
   * Waits until the preview's renderer has been fetched in the background, after which the
   * page needs nothing more from the network.
   */
  async rendererLoaded(): Promise<void> {
    await expect(this.preview).toHaveAttribute('data-renderer', 'ready', { timeout: 20_000 });
  }

  /** Waits until the canvas holds exactly this. */
  async holds(expected: Partial<Holding>): Promise<void> {
    if (expected.nodes !== undefined) {
      await expect(this.canvas).toHaveAttribute('data-nodes', String(expected.nodes));
    }
    if (expected.connections !== undefined) {
      await expect(this.canvas).toHaveAttribute('data-connections', String(expected.connections));
    }
    if (expected.sketch !== undefined) {
      await expect(this.canvas).toHaveAttribute('data-sketch-strokes', String(expected.sketch));
    }
  }

  /** Waits until the Mermaid text is exactly these lines. */
  async shows(...lines: readonly string[]): Promise<void> {
    await expect(this.text).toHaveText(lines.join('\n'), { useInnerText: true });
  }

  /** Waits until the preview has drawn the current text. */
  async previewReady(): Promise<void> {
    await expect(this.preview).toHaveAttribute('data-state', 'ready');
    await expect(this.preview.locator('svg')).toBeVisible();
  }

  /** Double-clicks a place on the canvas, which opens the label editor on an element there. */
  async doubleClick(at: Vec): Promise<void> {
    const origin = await this.origin();
    await this.page.mouse.dblclick(origin.x + at.x, origin.y + at.y);
  }

  /** Gives the element at a place a label, as a person would. */
  async label(at: Vec, text: string): Promise<void> {
    await this.doubleClick(at);
    await expect(this.labelEditor).toBeFocused();
    await this.labelEditor.fill(text);
    await this.labelEditor.press('Enter');
    await expect(this.labelEditor).toHaveCount(0);
  }

  /** A number that changes whenever what is drawn on the finished drawing's layer changes. */
  async picture(): Promise<number> {
    return this.canvas.locator('canvas[data-layer="document"]').evaluate((element) => {
      const layer = element as HTMLCanvasElement;
      const context = layer.getContext('2d');
      if (context === null) {
        return 0;
      }
      const { data } = context.getImageData(0, 0, layer.width, layer.height);
      let hash = 0;
      for (const value of data) {
        hash = (Math.imul(hash, 31) + value) | 0;
      }
      return hash;
    });
  }

  /** How many pixels of the finished drawing's layer have something drawn on them. */
  async inkedPixels(): Promise<number> {
    return this.canvas.locator('canvas[data-layer="document"]').evaluate((element) => {
      const layer = element as HTMLCanvasElement;
      const context = layer.getContext('2d');
      if (context === null) {
        return 0;
      }
      const { data } = context.getImageData(0, 0, layer.width, layer.height);
      let inked = 0;
      for (let index = 3; index < data.length; index += 4) {
        if (data[index] !== 0) {
          inked++;
        }
      }
      return inked;
    });
  }
}
