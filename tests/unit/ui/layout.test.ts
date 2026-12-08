// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { ElementRef } from '../../../src/core/model';
import {
  EDITOR_HEIGHT,
  EDITOR_MIN_WIDTH,
  editorBox,
  labelAnchor,
  pathMidpoint,
} from '../../../src/ui/canvas/layout';
import { box, connection, node } from '../../support/builders';

const CANVAS = { width: 800, height: 600 };

function nodeRef(x: number, y: number, width: number, height: number): ElementRef {
  return { kind: 'node', element: node(1, 'rectangle', box(x, y, width, height), [1]) };
}

describe('pathMidpoint', () => {
  it('is the middle of a single segment', () => {
    expect(
      pathMidpoint([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ]),
    ).toEqual({ x: 5, y: 0 });
  });

  it('is the middle of a slanted segment in both directions', () => {
    expect(
      pathMidpoint([
        { x: 2, y: 10 },
        { x: 8, y: 2 },
      ]),
    ).toEqual({ x: 5, y: 6 });
  });

  it('is measured along the length of the path, not by its number of points', () => {
    // 10 along and 100 down: halfway is 55 along the path, which is 45 down the long piece.
    expect(
      pathMidpoint([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 100 },
      ]),
    ).toEqual({ x: 10, y: 45 });
  });

  it('can lie on an early piece of a path with many points after it', () => {
    expect(
      pathMidpoint([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 10 },
        { x: 110, y: 10 },
        { x: 110, y: 20 },
      ]),
    ).toEqual({ x: 65, y: 0 });
  });

  it('can be a point of the path', () => {
    expect(
      pathMidpoint([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ]),
    ).toEqual({ x: 10, y: 0 });
  });

  it('passes over repeated points', () => {
    expect(
      pathMidpoint([
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 0 },
        { x: 20, y: 0 },
      ]),
    ).toEqual({ x: 10, y: 0 });
    expect(
      pathMidpoint([
        { x: 4, y: 4 },
        { x: 4, y: 4 },
        { x: 4, y: 12 },
      ]),
    ).toEqual({ x: 4, y: 8 });
  });

  it('is the point itself when every point is the same', () => {
    expect(
      pathMidpoint([
        { x: 3, y: 4 },
        { x: 3, y: 4 },
        { x: 3, y: 4 },
      ]),
    ).toEqual({ x: 3, y: 4 });
  });

  it('is the only point of a path of one point', () => {
    expect(pathMidpoint([{ x: 3, y: 4 }])).toEqual({ x: 3, y: 4 });
  });

  it('is the origin for an empty path', () => {
    expect(pathMidpoint([])).toEqual({ x: 0, y: 0 });
  });
});

describe('labelAnchor', () => {
  it('is the centre of a node', () => {
    expect(labelAnchor(nodeRef(10, 20, 100, 50), { nodes: [] })).toEqual({ x: 60, y: 45 });
  });

  it('is the middle of the part of a connection that lies between its nodes', () => {
    // The line runs from centre to centre; what shows is the part from x = 100 to x = 300.
    const nodes = [
      node(1, 'rectangle', box(0, 0, 100, 100), [1]),
      node(2, 'rectangle', box(300, 0, 200, 100), [2]),
    ];
    const line = connection(
      1,
      1,
      2,
      'directed',
      [3],
      [
        { x: 50, y: 50 },
        { x: 400, y: 50 },
      ],
    );
    const anchor = labelAnchor({ kind: 'connection', element: line }, { nodes });
    expect(anchor.x).toBeCloseTo(200, 1);
    expect(anchor.y).toBe(50);
  });

  it('is the middle of a connection that stops short of its nodes', () => {
    const nodes = [
      node(1, 'rectangle', box(0, 0, 100, 100), [1]),
      node(2, 'rectangle', box(300, 0, 200, 100), [2]),
    ];
    const line = connection(
      1,
      1,
      2,
      'directed',
      [3],
      [
        { x: 120, y: 50 },
        { x: 280, y: 90 },
      ],
    );
    expect(labelAnchor({ kind: 'connection', element: line }, { nodes })).toEqual({
      x: 200,
      y: 70,
    });
  });
});

describe('editorBox', () => {
  it('has a comfortable minimum width and a fixed height', () => {
    expect(EDITOR_MIN_WIDTH).toBe(140);
    expect(EDITOR_HEIGHT).toBe(30);
  });

  it('is centred on a node and as wide as the node', () => {
    expect(editorBox(nodeRef(100, 100, 200, 80), { nodes: [] }, CANVAS)).toEqual({
      x: 100,
      y: 125,
      width: 200,
      height: 30,
    });
  });

  it('is never narrower than the minimum, and stays centred', () => {
    expect(editorBox(nodeRef(100, 100, 60, 40), { nodes: [] }, CANVAS)).toEqual({
      x: 60,
      y: 105,
      width: 140,
      height: 30,
    });
  });

  it('is exactly as wide as a node of the minimum width', () => {
    expect(editorBox(nodeRef(100, 100, 140, 40), { nodes: [] }, CANVAS).width).toBe(140);
    expect(editorBox(nodeRef(100, 100, 141, 40), { nodes: [] }, CANVAS).width).toBe(141);
    expect(editorBox(nodeRef(100, 100, 139, 40), { nodes: [] }, CANVAS).width).toBe(140);
  });

  it('has the minimum width for a connection and is centred on the middle of its line', () => {
    const line = connection(
      1,
      1,
      2,
      'directed',
      [3],
      [
        { x: 100, y: 300 },
        { x: 500, y: 300 },
      ],
    );
    expect(editorBox({ kind: 'connection', element: line }, { nodes: [] }, CANVAS)).toEqual({
      x: 230,
      y: 285,
      width: 140,
      height: 30,
    });
  });

  it('is kept inside the left edge of the canvas', () => {
    const placed = editorBox(nodeRef(0, 100, 60, 40), { nodes: [] }, CANVAS);
    expect(placed).toEqual({ x: 4, y: 105, width: 140, height: 30 });
  });

  it('is kept inside the right edge of the canvas', () => {
    const placed = editorBox(nodeRef(760, 100, 60, 40), { nodes: [] }, CANVAS);
    expect(placed).toEqual({ x: 656, y: 105, width: 140, height: 30 });
    expect(placed.x + placed.width).toBe(CANVAS.width - 4);
  });

  it('is kept inside the top edge of the canvas', () => {
    const placed = editorBox(nodeRef(100, 0, 200, 20), { nodes: [] }, CANVAS);
    expect(placed).toEqual({ x: 100, y: 4, width: 200, height: 30 });
  });

  it('is kept inside the bottom edge of the canvas', () => {
    const placed = editorBox(nodeRef(100, 580, 200, 40), { nodes: [] }, CANVAS);
    expect(placed).toEqual({ x: 100, y: 566, width: 200, height: 30 });
    expect(placed.y + placed.height).toBe(CANVAS.height - 4);
  });

  it('touches the margin without being moved when it only just fits', () => {
    // Centred at (74, 19): the box spans x 4 to 144 and y 4 to 34.
    expect(editorBox(nodeRef(44, 9, 60, 20), { nodes: [] }, CANVAS)).toEqual({
      x: 4,
      y: 4,
      width: 140,
      height: 30,
    });
    // Centred at (726, 581): the box spans x 656 to 796 and y 566 to 596.
    expect(editorBox(nodeRef(696, 571, 60, 20), { nodes: [] }, CANVAS)).toEqual({
      x: 656,
      y: 566,
      width: 140,
      height: 30,
    });
  });

  it('is no wider than the canvas for a node that is wider than the canvas', () => {
    expect(editorBox(nodeRef(-100, 100, 1000, 80), { nodes: [] }, CANVAS)).toEqual({
      x: 4,
      y: 125,
      width: 792,
      height: 30,
    });
  });

  it('keeps its minimum size at the top-left of a canvas that is smaller than it', () => {
    expect(editorBox(nodeRef(20, 5, 60, 10), { nodes: [] }, { width: 100, height: 20 })).toEqual({
      x: 4,
      y: 4,
      width: 140,
      height: 30,
    });
  });
});
