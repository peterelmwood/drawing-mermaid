// Performance budget PB-2 (plan, Performance budgets; spec SC-006): one conversion pass
// (recognize the eligible strokes, apply the conversion, generate the Mermaid text) over a
// drawing with 100 converted elements and 500 eligible strokes takes at most 16 ms, as the
// median of 30 runs.
//
// A pass remembers what it found for each stroke, so what a pass costs depends on how many of
// the strokes are new to it. In the app nearly all of them were examined by the pass before,
// which is what the 16 ms budget is measured on. The first pass over strokes that have never
// been examined (after opening a file) is measured too, against the 100 ms of PB-3.
//
// Run with `npm run perf`. It is a plain Node script, not a Vitest file: Vitest reaches every
// imported function through a module object, which makes this code about three times slower
// than it is in the built app.

import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { eligibleStrokes, type EditState } from '../../src/core/model';
import { drawn } from '../support/builders';
import {
  conversionPass,
  hexagonsAndTiltedShapes,
  largeDrawing,
  lateArrowheads,
  nextStrokes,
  overdrawnPairs,
} from '../support/large-drawing';

const BUDGET_MS = 16;
const FIRST_PASS_BUDGET_MS = 100;
const RUNS = 30;
const WARM_UP_RUNS = 5;
const FIRST_PASS_RUNS = 7;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1]! + sorted[middle]!) / 2 : sorted[middle]!;
}

/** The median time of one pass over each state that `stateFor` gives, after some passes to warm up. */
function medianPass(stateFor: (run: number) => EditState, runs: number): number {
  const times: number[] = [];
  for (let run = 0; run < WARM_UP_RUNS + runs; run++) {
    const state = stateFor(run);
    const before = performance.now();
    conversionPass(state);
    const elapsed = performance.now() - before;
    if (run >= WARM_UP_RUNS) {
      times.push(elapsed);
    }
  }
  return median(times);
}

interface Measurement {
  readonly name: string;
  readonly budgetMs: number;
  readonly medianMs: number;
}

const measurements: Measurement[] = [];

function measure(
  name: string,
  budgetMs: number,
  stateFor: (run: number) => EditState,
  runs = RUNS,
): void {
  measurements.push({ name, budgetMs, medianMs: medianPass(stateFor, runs) });
}

// The drawing the budget is defined for, with real work for a pass to do: it finds new shapes
// and connections among the strokes.
const mixed = largeDrawing({ pending: 500, kind: 'mixed' });
assert.equal(mixed.document.nodes.length + mixed.document.connections.length, 100);
assert.equal(eligibleStrokes(mixed.document).length, 500);
const afterMixed = conversionPass(mixed).state.document;
assert.ok(afterMixed.nodes.length >= 60 + 90, 'the pass finds the shapes');
assert.ok(afterMixed.connections.length >= 40 + 70, 'the pass finds the connections');
measure('shapes, lines and scribbles to convert', BUDGET_MS, () => mixed);

// 500 strokes that no pass will ever convert.
const scribbles = largeDrawing({ pending: 500, kind: 'scribbles' });
assert.equal(conversionPass(scribbles).state, scribbles);
measure('nothing to convert', BUDGET_MS, () => scribbles);

// 496 strokes that stay sketch and have been through a pass, then 4 strokes never seen before
// on each run: the pass the app runs when the pen has paused.
const sketch = largeDrawing({ pending: 496, kind: 'scribbles' });
conversionPass(sketch);
const withNewStrokes = Array.from({ length: WARM_UP_RUNS + RUNS }, (_, run) =>
  drawn(nextStrokes(run), sketch),
);
assert.equal(eligibleStrokes(withNewStrokes[0]!.document).length, 500);
const afterNew = conversionPass(drawn(nextStrokes(WARM_UP_RUNS + RUNS), sketch)).state.document;
assert.equal(afterNew.nodes.length, 61);
assert.equal(afterNew.connections.length, 41);
measure('a shape and a line newly drawn', BUDGET_MS, (run) => withNewStrokes[run]!);

// Feature 002 (SC-014): 460 strokes that stay sketch, then an arrowhead on each of the 40
// connections that are already converted. The pass has to try every one of the 500 strokes
// against both ends of every connection, and amends all 40.
const plainLines = largeDrawing({ pending: 460, kind: 'scribbles' });
conversionPass(plainLines);
const withLateHeads = drawn(lateArrowheads(plainLines, 40), plainLines);
assert.equal(eligibleStrokes(withLateHeads.document).length, 500);
assert.ok(withLateHeads.document.connections.every((link) => link.direction === 'undirected'));
const afterHeads = conversionPass(withLateHeads).state.document;
assert.equal(afterHeads.nodes.length, 60);
assert.equal(afterHeads.connections.length, 40);
assert.ok(
  afterHeads.connections.every((link) => link.direction === 'directed'),
  'the pass gives every connection its arrowhead',
);
assert.equal(afterHeads.conversions.at(-1)!.amendedConnectionIds.length, 40);
measure('late arrowheads on existing connections', BUDGET_MS, () => withLateHeads);

// Feature 002 (SC-014): 460 strokes that stay sketch and 20 pairs of strokes drawn over each
// other. Each pair closes on itself, so every pass finds 20 closed chains that are no shapes
// and has to look past them; what it found out about them the first time is remembered.
const withPairs = drawn(overdrawnPairs(20), largeDrawing({ pending: 460, kind: 'scribbles' }));
assert.equal(eligibleStrokes(withPairs.document).length, 500);
assert.equal(conversionPass(withPairs).state, withPairs, 'no pair is ever converted');
measure('overdrawn pairs that never complete', BUDGET_MS, () => withPairs);

// Feature 002 (SC-014): 460 strokes that stay sketch, and 40 shapes of the kinds this feature
// added, for the pass to convert: 20 hexagons and 20 long shapes drawn at an angle.
const withNewShapes = (seed: number): EditState =>
  drawn(hexagonsAndTiltedShapes(40, 1, seed), largeDrawing({ pending: 460, kind: 'scribbles' }));
const newShapes = withNewShapes(0);
assert.equal(eligibleStrokes(newShapes.document).length, 500);
const afterNewShapes = conversionPass(newShapes).state.document;
assert.equal(afterNewShapes.nodes.length, 60 + 40, 'the pass finds every new shape');
assert.equal(afterNewShapes.nodes.filter((node) => node.shape === 'hexagon').length, 20);
measure('hexagons and tilted long shapes to convert', BUDGET_MS, () => newShapes);

// The same, with a drawing of its own for every run: nothing about its strokes is remembered.
const unseenShapes = Array.from({ length: WARM_UP_RUNS + FIRST_PASS_RUNS }, (_, run) =>
  withNewShapes(run + 1),
);
measure(
  'first pass over hexagons and tilted long shapes',
  FIRST_PASS_BUDGET_MS,
  (run) => unseenShapes[run]!,
  FIRST_PASS_RUNS,
);

// Every run gets a drawing of its own, so nothing about its strokes is remembered.
const unseen = Array.from({ length: WARM_UP_RUNS + FIRST_PASS_RUNS }, () =>
  largeDrawing({ pending: 500, kind: 'mixed' }),
);
measure(
  'first pass over 500 strokes',
  FIRST_PASS_BUDGET_MS,
  (run) => unseen[run]!,
  FIRST_PASS_RUNS,
);

let failed = false;
for (const { name, budgetMs, medianMs } of measurements) {
  const within = medianMs <= budgetMs;
  failed ||= !within;
  console.log(
    `${within ? 'ok  ' : 'FAIL'} PB-2 ${name}: median ${medianMs.toFixed(2)} ms (budget ${String(budgetMs)} ms)`,
  );
}
if (failed) {
  console.error('The conversion pass is over its budget.');
  process.exitCode = 1;
}
