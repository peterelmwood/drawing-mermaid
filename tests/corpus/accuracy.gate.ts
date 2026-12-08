// @vitest-environment jsdom
//
// The accuracy gate (constitution, Principle I; spec SC-002 and SC-003). Every sketch in
// tests/corpus/sketches is drawn into an empty session, with a conversion after each pause,
// and the Mermaid text that results is compared with the text its author expected.
//
// Run with `npm run accuracy`. After a deliberate improvement, record the new rate with
// `npm run accuracy:baseline`.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import { generateMermaid } from '../../src/core/mermaid';
import { emptyState, formatId, perform, type EditState } from '../../src/core/model';
import { recognize } from '../../src/core/recognition';
import { unwrap } from '../support/builders';

/** The share of sketches that must match exactly (spec SC-002). */
const REQUIRED_RATE = 0.9;

interface Sketch {
  readonly name: string;
  readonly description: string;
  readonly passes: readonly (readonly (readonly [number, number, number])[])[][];
  readonly expected: string | null;
}

interface Baseline {
  readonly sketches: number;
  readonly matched: number;
  readonly rate: number;
}

const here = dirname(fileURLToPath(import.meta.url));
const sketchDirectory = join(here, 'sketches');
const baselinePath = join(here, 'baseline.json');

const sketches: Sketch[] = readdirSync(sketchDirectory)
  .filter((file) => file.endsWith('.json'))
  .sort()
  .map((file) => JSON.parse(readFileSync(join(sketchDirectory, file), 'utf8')) as Sketch);

/** Draws the sketch pass by pass, converting after each one, as the app would. */
function drawAndConvert(sketch: Sketch): EditState {
  let state = emptyState();
  for (const pass of sketch.passes) {
    for (const stroke of pass) {
      state = unwrap(
        perform(state, {
          kind: 'addStroke',
          stroke: {
            id: formatId('stroke', state.document.nextIds.stroke),
            points: stroke.map(([x, y, t]) => ({ x, y, t })),
            held: false,
          },
        }),
      );
    }
    const command = recognize(state.document);
    if (command !== null) {
      state = unwrap(perform(state, command));
    }
  }
  return state;
}

const results = sketches.map((sketch) => {
  const state = drawAndConvert(sketch);
  return { sketch, state, text: generateMermaid(state.document) };
});
const mismatches = results.filter((result) => result.text !== result.sketch.expected);
const matched = results.length - mismatches.length;
const rate = results.length === 0 ? 0 : matched / results.length;

describe('accuracy corpus', () => {
  it('has at least 40 sketches', () => {
    expect(sketches.length).toBeGreaterThanOrEqual(40);
  });

  it('converts at least 90% of the sketches to exactly the expected Mermaid text', () => {
    const report = mismatches
      .map(
        (result) =>
          `${result.sketch.name}: ${result.sketch.description}\n  expected: ${JSON.stringify(result.sketch.expected)}\n  got:      ${JSON.stringify(result.text)}`,
      )
      .join('\n');
    console.log(
      `Accuracy: ${String(matched)} of ${String(results.length)} sketches match exactly (${(rate * 100).toFixed(1)}%).${report === '' ? '' : `\n${report}`}`,
    );
    expect(rate).toBeGreaterThanOrEqual(REQUIRED_RATE);
  });

  it('is no less accurate than the recorded baseline', () => {
    if (process.env.UPDATE_BASELINE === '1') {
      const baseline: Baseline = { sketches: results.length, matched, rate };
      writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`);
      return;
    }
    const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')) as Baseline;
    expect(rate).toBeGreaterThanOrEqual(baseline.rate);
  });

  it('never loses a stroke (SC-003)', () => {
    for (const { sketch, state } of results) {
      const drawn = sketch.passes.flat().map((stroke) => stroke.map(([x, y, t]) => ({ x, y, t })));
      expect(
        state.document.strokes.map((stroke) => stroke.points),
        sketch.name,
      ).toEqual(drawn);
    }
  });

  it('only ever produces text that Mermaid accepts', async () => {
    mermaid.initialize({ startOnLoad: false });
    for (const { sketch, text } of results) {
      if (text !== null) {
        await expect(mermaid.parse(text), sketch.name).resolves.toBeTruthy();
      }
    }
  });
});
