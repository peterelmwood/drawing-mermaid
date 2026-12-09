# Implementation Plan: Close the Recognition Gaps

**Branch**: `002-recognition-gaps` | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/002-recognition-gaps/spec.md`

## Summary

Close the four recognition limits recorded by the first feature ([001 research](../001-sketch-to-mermaid/research.md), R2 to R4):

1. An arrowhead drawn after its line was converted joins the existing connection, as part of an undoable conversion (US1).
2. A hexagon becomes a Mermaid hexagon node, and a polygon that is none of the known shapes stays as ink instead of becoming a circle (US2).
3. A shape with a side drawn over twice is recognized, and the retraced stroke is absorbed into the node (US3).
4. A long shape is recognized at any angle; near-square shapes keep the 15 degree rule (US4).

Technical approach: all of the work is in the UI-free core, plus one tidy shape in the renderer.

- **Model**: the `convert` command and the conversion record learn to amend an existing connection (before and after, kept in history so undo and redo are exact). The node shape set gains `hexagon`.
- **Recognition**: (a) the outline fit gains a second reading, the polygon reading (corners and how straight the sides are), which accepts hexagons and refuses other polygons before the superellipse verdict is used; (b) the tilt estimate no longer stops at 15 degrees for long shapes, and the node of a shape recognized beyond 15 degrees gets the box of the straightened outline; (c) the chain search for outlines made of several strokes only keeps a closed chain that is a shape, so a failed chain no longer uses up its strokes, and leftover strokes that run along an accepted outline are absorbed; (d) leftover strokes are tried as arrowheads on the ends of existing connections.
- **Persistence**: saved-result format version 2 (hexagon, amendments). Version 1 files are read with the version 1 schema and upgraded in memory.
- **Proof**: new corpus scenes for each behavior, version 1 file fixtures written by the first version's code before the format changes, unit and property tests with the code they cover, the unchanged mutation gate, and added cases in the conversion-time gate.

## Technical Context

**Language/Version**: TypeScript 6.0 (strict mode), Node.js 24 for tooling. Unchanged from 001.

**Primary Dependencies**: unchanged. Runtime: `mermaid` 12, `zod` 4. No dependency is added.

**Storage**: user-saved JSON files (`*.dmd.json`). The format goes from version 1 to version 2; version 1 files stay readable (contracts/saved-result-format.md).

**Testing**: unchanged tooling: Vitest 5, fast-check 4, StrykerJS 10, Playwright 1.65, the accuracy corpus, the conversion-time gate, the license check.

**Target Platform**: current Chrome, Edge, Firefox and Safari on desktop and tablet. Static site; no backend.

**Project Type**: single-project client-side web application.

**Performance Goals**: the budgets of 001 are carried over unchanged, and this feature adds cases to the PB-2 measurement.

| ID | Budget | Scale | Measured by |
| --- | --- | --- | --- |
| PB-1 | Pointer-move handling: median ≤ 1 ms, p95 ≤ 4 ms | 500 strokes, 100 elements on canvas | Playwright (Chromium); existing spec, unchanged |
| PB-2 | Conversion pass (recognize, apply, generate Mermaid text): median ≤ 16 ms; first pass over strokes never examined before: median ≤ 100 ms | 500 eligible strokes, 100 existing elements | `npm run perf`, median of 30 runs (7 for the first pass). New cases: late arrowheads on existing connections; overdrawn pairs that never complete; hexagons and tilted long shapes among the strokes |
| PB-3 | Pause elapsed to canvas and Mermaid text updated: median ≤ 100 ms over five conversions, none above 300 ms | 500 strokes, 100 elements | Playwright (Chromium); existing spec, unchanged |
| PB-4 | Preview render: ≤ 250 ms | 25 elements | Playwright (Chromium); existing spec, unchanged |

Starting point, measured on this branch before any change (2026-12-08): PB-2 medians 4.5 ms, 4.8 ms and 5.7 ms for the three existing cases, and 49 ms for the first pass. PB-2 and PB-3 implement SC-014 (001 SC-006); PB-1 implements 001 SC-007.

**Constraints**: recognition stays deterministic and on-device (FR-075); the core has no DOM access; no stroke is ever dropped; every sketch of the corpus that matches today still matches (FR-074); version 1 files open with identical content (FR-071); mutation score of `src/core` stays at 80 or better.

**Scale/Scope**: one user, one drawing; up to 500 strokes and 100 converted elements; 26 functional requirements (FR-050 to FR-075) across 4 user stories. Starting accuracy: 107 of 108 corpus sketches (the miss, `loose-line-2`, reads a rectangle as a rounded rectangle and is not part of this feature).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | How this plan satisfies it | Status |
| --- | --- | --- |
| I. Accurate Conversion | The feature removes a wrong answer (polygons read as circles) and three missed ones. Each new verdict has a refusal band: a polygon reading that is not clearly straight-sided falls back to the first version's verdict, and anything not confidently recognized stays as ink. A late arrowhead only joins a connection end it fits by the same thresholds as an arrowhead drawn with its line. Every new behavior has corpus scenes, including scenes that must not convert; the baseline may only rise. Two existing sketches (`late-arrowhead-1` and `-2`) get a new expected diagram because FR-050 changes what is correct; this re-labelling is listed for the owner's approval at the review gate. | Pass |
| II. Strokes Are the Source of Truth | No stroke is deleted. Absorbed strokes and late arrowheads are linked to their element through `strokeIds`, and each conversion record lists the strokes it converted and the connections it amended, so the stroke-to-element mapping stays complete in the document and in the saved file. Round trip is property-tested with amendments and hexagons generated. | Pass |
| III. Automatic, and Always Reversible | Amending a connection is part of the `convert` command, which stores the connection before and after. Reverting restores the connection exactly and holds the arrowhead's strokes; applying again restores the amended state without recognition. The history laws are property-tested with amendments. | Pass |
| IV. Responsive Performance | Budgets PB-1 to PB-4 are unchanged, and PB-2 gains cases for each new code path. Fits of chains are remembered against their strokes so that a chain refused once is not fitted again by every later pass. | Pass. The preview deviation recorded by 001 (Complexity Tracking there) is untouched by this feature. |
| V. User-Friendly by Default | No new setting and no new command. The status message says when a connection was updated. | Pass |
| VI. Unit and Mutation Tests | Each task ships its unit tests. New thresholds get boundary cases at exact values. The mutation gate over `src/core` stays at 80. Tests stay seeded and deterministic. | Pass |
| VII. Well-Built Code | Two new modules with one responsibility each (`polygon.ts`, the polygon reading; `retrace.ts`, whether a stroke runs along an outline); everything else extends existing modules. No dependency, no setting, no abstraction beyond what a requirement needs. All thresholds stay in `thresholds.ts`. | Pass |

**Product constraint, saved-result format**: the format changes, so its version goes to 2, its documentation is rewritten for version 2, version 1 files open correctly, and an app that only knows version 1 refuses a version 2 file with its existing "made by a newer version" message. This meets the constitution's rule for format changes.

**Post-design re-check (after Phase 1)**: the data model, contracts and quickstart introduce no violation. Complexity Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/002-recognition-gaps/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R11 to R17, with prototype measurements
├── data-model.md        # Phase 1: changes to the entities, invariants and commands of 001
├── quickstart.md        # Phase 1: gates and manual scenarios for this feature
├── contracts/
│   ├── saved-result-format.md   # Version 2 of the file format, as changes to version 1
│   ├── mermaid-output.md        # The hexagon node line
│   └── ui-contract.md           # Tidy hexagon, status message for an updated connection
├── checklists/
│   └── requirements.md
└── tasks.md             # Created by /speckit-tasks
```

### Source Code (repository root)

Files this feature adds (`+`) or changes (`~`). Everything else is untouched.

```text
src/
├── core/
│   ├── model/
│   │   ├── types.ts             ~ hexagon shape; ConnectionAmendment; amendments on convert (exported by index.ts)
│   │   ├── document.ts          ~ shape list; conversion invariants with amended connections
│   │   └── commands.ts          ~ apply and revert of convert with amendments
│   ├── recognition/
│   │   ├── polygon.ts           + the polygon reading: corners, straightness, residual
│   │   ├── shape-fit.ts         ~ hexagon and polygon verdicts; tilt of long shapes; upright box
│   │   ├── outlines.ts          ~ chain search keeps only chains that are shapes; chain memo
│   │   ├── retrace.ts           + whether a stroke runs along an outline (absorbing)
│   │   ├── connections.ts       ~ attachment to a tilted shape; arrowheads on existing connections
│   │   ├── recognize.ts         ~ puts the above together; builds amendments
│   │   └── thresholds.ts        ~ the new named constants
│   ├── mermaid/generate.ts      ~ hexagon brackets
│   ├── persistence/
│   │   ├── schema.ts            ~ version 2 schema; version 1 schema kept for reading
│   │   ├── parse.ts             ~ reads versions 1 and 2; upgrades version 1 in memory
│   │   └── serialize.ts         ~ writes version 2
│   └── session/tidy.ts          ~ inside test for the hexagon
└── ui/
    ├── canvas/renderer.ts       ~ draws the tidy hexagon; label width for it
    └── messages.ts              ~ "updated 1 connection" in the conversion message

tests/
├── unit/                        ~ mirrors every file above; + polygon.test.ts, retrace.test.ts
├── property/                    ~ history and persistence laws with amendments and hexagons
├── support/
│   ├── sketch.ts                ~ sketchHexagon, sketchPolygon, a retraced side
│   ├── scene.ts                 ~ hexagon nodes; late arrowheads in a later pass
│   ├── arbitraries.ts           ~ generated sessions that include amendments and hexagons
│   └── large-drawing.ts         ~ the added PB-2 cases
├── fixtures/v1/                 + saved results written by the first version's code
├── corpus/
│   ├── scenes.ts                ~ scenes for the four behaviors; late-arrowhead re-labelled
│   ├── sketches/                ~ regenerated; existing files unchanged except late-arrowhead
│   ├── accuracy.gate.ts         ~ no recorded sketch lost; per-group counts; no node from a refused polygon
│   └── baseline.json            ~ names of the matching sketches; recorded again after the feature passes
├── perf/conversion.gate.ts      ~ the added PB-2 cases
└── e2e/
    ├── support/draw.ts          ~ drawing helpers the new spec needs
    └── recognition-gaps.spec.ts + late arrowhead, hexagon, in the real UI

scripts/
├── generate-corpus.ts           ~ writes a scene's optional group into its sketch files
└── update-baseline.ts           ~ records matching names; refuses to drop one outside RELABELLED

docs/file-format.md              ~ version 2
README.md                        ~ "What it does" and known limits
specs/001-sketch-to-mermaid/research.md  ~ one-line pointers from the closed limitations to this feature
```

**Structure Decision**: unchanged from 001: a single project with the boundary between `src/core` (pure, mutation-tested) and `src/ui` (thin). The feature adds two small core modules, `recognition/polygon.ts` and `recognition/retrace.ts`, each with one responsibility, and extends existing modules otherwise.

## Quality Gates

The gates are those of 001 ([quickstart](../001-sketch-to-mermaid/quickstart.md)); this feature changes what three of them measure.

| Gate | Script | What this feature adds |
| --- | --- | --- |
| 1. Static checks | `npm run lint`, `npm run typecheck` | nothing |
| 2. Unit and property tests | `npm test` | tests for every changed module; version 1 fixtures open identically (SC-013); history laws with amendments (SC-012) |
| 3. Mutation score | `npm run mutation` | the new core code is mutated like the rest; score stays at 80 or better |
| 4. Accuracy corpus | `npm run accuracy` | at least 30 new sketches (SC-010); a check that no sketch that matched at the start of this feature has stopped matching (SC-009, FR-074); no node from a refused polygon (SC-011). The baseline is re-recorded with `npm run accuracy:baseline` once the feature passes |
| 5. Performance budgets | `npm run perf`, timing specs in `npm run e2e` | PB-2 cases for late arrowheads, overdrawn pairs, hexagons and tilted shapes |
| End-to-end flows | `npm run e2e` | `recognition-gaps.spec.ts` |
| Dependency licenses | `npm run licenses` | nothing (no new dependency) |

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

No violations. The preview-rendering deviation recorded in the 001 plan is not affected by this feature.
