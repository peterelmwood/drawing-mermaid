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

// Feature 002 (specs/002-recognition-gaps): SC-009, SC-010 and SC-011.
const GROUPS = ['late-arrowhead', 'polygon', 'overdrawn', 'rotation'] as const;
const REQUIRED_PER_GROUP = 6;
const REQUIRED_GROUPED_RATE = 0.9;
const REQUIRED_SKETCHES_WITH_GROUPS = 138;
const REQUIRED_RATE_WITH_GROUPS = 0.95;
/** Outlines that are no node shape: a sketch named after one must never produce a node. */
const REFUSED_OUTLINE = /^(triangle|star|pentagon|heptagon|octagon)(-|$)/;

interface Sketch {
  readonly name: string;
  readonly description: string;
  readonly group?: (typeof GROUPS)[number];
  readonly passes: readonly (readonly (readonly [number, number, number])[])[][];
  readonly expected: string | null;
}

interface Baseline {
  readonly sketches: number;
  readonly matched: number;
  readonly rate: number;
  /** The sketches that matched when the baseline was recorded; none of them may be lost. */
  readonly matchedNames: readonly string[];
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
const matchedNames = results
  .filter((result) => result.text === result.sketch.expected)
  .map((result) => result.sketch.name);
const grouped = results.filter((result) => result.sketch.group !== undefined);

/** The sketches recorded as matching in the baseline that do not match now. */
function lostSketches(baseline: Baseline): string[] {
  const now = new Set(matchedNames);
  return baseline.matchedNames.filter((name) => !now.has(name));
}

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
    const recorded = JSON.parse(readFileSync(baselinePath, 'utf8')) as Partial<Baseline>;
    if (process.env.UPDATE_BASELINE === '1') {
      // A recorded sketch may only be dropped when the baseline script names it as re-labelled.
      const relabelled = new Set((process.env.RELABELLED_SKETCHES ?? '').split(','));
      const lost = lostSketches({
        ...recorded,
        matchedNames: recorded.matchedNames ?? [],
      } as Baseline);
      expect(lost.filter((name) => !relabelled.has(name))).toEqual([]);
      const baseline: Baseline = { sketches: results.length, matched, rate, matchedNames };
      writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`);
      return;
    }
    expect(rate).toBeGreaterThanOrEqual(recorded.rate ?? 1);
  });

  it('still converts every sketch that matched at the recorded baseline (002 FR-074)', () => {
    if (process.env.UPDATE_BASELINE === '1') {
      return;
    }
    const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')) as Baseline;
    expect(baseline.matchedNames.length).toBe(baseline.matched);
    expect(lostSketches(baseline)).toEqual([]);
  });

  it('never makes a node from an outline that is no node shape (002 SC-011)', () => {
    const refused = results.filter((result) => REFUSED_OUTLINE.test(result.sketch.name));
    expect(refused.length).toBeGreaterThanOrEqual(2);
    for (const { sketch, state } of refused) {
      expect(state.document.nodes, sketch.name).toEqual([]);
    }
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

  // The sketches of feature 002 name the behavior they judge. Until the first of them is
  // written there is nothing to count.
  describe.skipIf(grouped.length === 0)('the sketches of feature 002', () => {
    it.each(GROUPS)('has at least 6 sketches for %s (SC-010)', (group) => {
      const count = grouped.filter((result) => result.sketch.group === group).length;
      expect(count).toBeGreaterThanOrEqual(REQUIRED_PER_GROUP);
    });

    it('converts at least 90% of them to exactly the expected Mermaid text (SC-010)', () => {
      const matching = grouped.filter((result) => result.text === result.sketch.expected);
      expect(matching.length / grouped.length).toBeGreaterThanOrEqual(REQUIRED_GROUPED_RATE);
    });

    it('brings the set to at least 138 sketches, 95% of them matching (SC-009)', () => {
      expect(results.length).toBeGreaterThanOrEqual(REQUIRED_SKETCHES_WITH_GROUPS);
      expect(rate).toBeGreaterThanOrEqual(REQUIRED_RATE_WITH_GROUPS);
    });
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
