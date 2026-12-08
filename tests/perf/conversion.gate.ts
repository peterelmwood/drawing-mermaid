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
import { conversionPass, largeDrawing, nextStrokes } from '../support/large-drawing';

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
