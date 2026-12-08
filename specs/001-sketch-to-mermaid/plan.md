# Implementation Plan: Baseline Sketch-to-Mermaid Converter

**Branch**: `001-sketch-to-mermaid` | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-sketch-to-mermaid/spec.md`

## Summary

Build the first version of drawing-mermaid: a client-only browser app where the user sketches a flowchart on a canvas and, after a configurable pause, the app converts the unconverted strokes into flowchart nodes and connections and shows the equivalent Mermaid text and a rendered preview. Conversions are undoable back to the exact strokes, labels are typed, and results save to and reopen from a versioned file that keeps every stroke, the stroke-to-element links, and the undo history.

Technical approach: a UI-free TypeScript core holds the document model, a command-based undo history, deterministic geometry recognition (superellipse-exponent shape fitting plus endpoint-attachment rules for connections), the Mermaid generator, and file persistence. A thin DOM and Canvas 2D layer handles pointer input, drawing and panels. Mermaid's own library renders the preview, loaded lazily. The core is gated by unit tests, property-based tests, StrykerJS mutation testing, a labelled sketch corpus, and performance budgets.

## Technical Context

**Language/Version**: TypeScript 6.0 (strict mode), pinned below 6.1 because typescript-eslint 8 supports `<6.1.0`. Node.js 24 for tooling.

**Primary Dependencies**: runtime: `mermaid` 12 (preview rendering and validity checking), `zod` 4 (saved-file validation). Build and tooling: Vite 8. No UI framework: the interface is one canvas, one output panel and a toolbar, built with the DOM directly.

**Storage**: user-saved JSON files (`*.dmd.json`) via browser download and file picker; `localStorage` for the pause-duration preference. No server, no database.

**Testing**: Vitest 5 (unit tests for `src/core` and, under jsdom, for `src/ui`), fast-check 4 (property-based tests for history, persistence and generator validity), StrykerJS 10 with the Vitest runner and TypeScript checker (mutation testing of `src/core`), Playwright 1.65 (end-to-end flows and in-browser timing), plus project gates run through Vitest and `tsx`: the accuracy corpus, the performance budget, and the dependency license check.

**Target Platform**: current Chrome, Edge, Firefox and Safari on desktop and tablet. Static site; no backend.

**Project Type**: single-project client-side web application.

**Performance Goals** (budgets; measurement in [research.md](research.md#r8-performance-budgets-and-how-they-are-measured)):

| ID | Budget | Scale | Measured by |
| --- | --- | --- | --- |
| PB-1 | Pointer-move handling: median ≤ 1 ms, p95 ≤ 4 ms | 500 strokes, 100 elements on canvas | Playwright (Chromium), timing synchronous event dispatch |
| PB-2 | Conversion pass (recognize, apply, generate Mermaid text): median ≤ 16 ms; the first pass over strokes never examined before (after opening a file): median ≤ 100 ms | 500 eligible strokes, 100 existing elements | `npm run perf` (a plain Node script), median of 30 runs (7 for the first pass) |
| PB-3 | Pause elapsed to canvas and Mermaid text updated: median ≤ 100 ms over five conversions, none above 300 ms | 500 strokes, 100 elements | Playwright (Chromium) |
| PB-4 | Preview render: ≤ 250 ms | 25 elements | Playwright (Chromium), reported at 100 elements |

PB-1 implements SC-007 (ink within 50 ms). PB-2 and PB-3 implement SC-006 (result visible within 0.3 s).

**Constraints**: works fully offline after load; no network calls with user data (FR-049); recognition is deterministic (FR-009); the core has no DOM access; every dependency that ships with the app has a license on the MIT-compatible allow-list in `scripts/check-licenses.ts`. One transitive dependency of Mermaid, `elkjs` (EPL-2.0 or GPL-3.0-or-later), is installed but not shipped: the build replaces it with a stub and the app uses Mermaid's `dagre` layout (research R9).

**Scale/Scope**: one user, one drawing at a time; up to 500 strokes and 100 converted elements per drawing; 49 functional requirements across 5 user stories.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | How this plan satisfies it | Status |
| --- | --- | --- |
| I. Accurate Conversion | Every element is created from a recorded set of stroke ids; the generator emits exactly one node or link per element. Unrecognized or ambiguous strokes are left untouched (dead zones between shape classes). Validity is checked by running Mermaid's parser over corpus output and generated labels. A labelled corpus with a committed baseline blocks accuracy regressions. | Pass |
| II. Strokes Are the Source of Truth | Strokes are never deleted by conversion; elements hold `strokeIds`. The saved file holds strokes, Mermaid text, conversions (the mapping) and history. Round-trip equivalence is property-tested. | Pass |
| III. Automatic, and Always Reversible | A scheduler starts conversion after the configured pause and never during a stroke. Each conversion is one history command whose revert restores the strokes. History is saved in the file so conversions stay undoable after reopening. | Pass |
| IV. Responsive Performance | Budgets PB-1 to PB-4 above, each with an automated measurement. Ink is drawn incrementally on its own layer so per-event cost does not grow with drawing size. Conversion is synchronous, runs only when no stroke is in progress, and is budgeted to one frame. | Pass, with one recorded deviation (preview rendering; see Complexity Tracking) |
| V. User-Friendly by Default | Default pause of 1.5 s; no setup. Unsaved-changes prompts on new, open and leave. Plain-language errors with a next step. Keyboard access to all non-drawing commands. | Pass |
| VI. Unit and Mutation Tests | Unit tests ship in the same task as the code they cover, for `src/ui` as well as `src/core`. StrykerJS mutates all of `src/core` with a break threshold of 80; rules that do not need the DOM are placed in the core so they are mutation-tested. Tests use injected clocks and seeded generators, so they are deterministic. | Pass |
| VII. Well-Built Code | `src/core` is pure TypeScript with no DOM imports, enforced by a lint rule. Modules map one-to-one to responsibilities, and each core module exposes its public interface through its `index.ts`; `src/ui` may import only from those. ESLint (strict, type-checked), Prettier and `tsc` run with zero warnings. Two runtime dependencies, each tied to a requirement, with licenses checked automatically. | Pass |

**Post-design re-check (after Phase 1)**: the data model, contracts and quickstart introduce no new violations. The one deviation remains the preview-rendering item recorded below. It is stated in the spec (FR-019, SC-007, Assumptions) and needs the project owner's approval at the review gate before implementation, as the constitution's governance requires for a recorded violation.

## Project Structure

### Documentation (this feature)

```text
specs/001-sketch-to-mermaid/
├── plan.md              # This file
├── research.md          # Phase 0: decisions and rationale
├── data-model.md        # Phase 1: entities, invariants, commands
├── quickstart.md        # Phase 1: run and validation guide
├── contracts/
│   ├── saved-result-format.md   # The *.dmd.json file format, version 1
│   ├── mermaid-output.md        # Exact shape of the generated Mermaid text
│   └── ui-contract.md           # Regions, commands, shortcuts, test hooks
├── checklists/
│   └── requirements.md
└── tasks.md             # Created by /speckit-tasks
```

### Source Code (repository root)

```text
index.html
src/
├── main.ts                  # Entry point: builds the UI and wires it to a session
├── styles.css
├── core/                    # UI-free, mutation-tested
│   ├── geometry/            # Points, bounds, path length, resampling, turn angles
│   ├── model/               # Document types, ids, invariants, commands, history
│   ├── recognition/         # Outline assembly, shape fit, connections, arrowheads
│   ├── mermaid/             # Text generator, label escaping, flow direction
│   ├── persistence/         # Saved-result schema, serialize, parse and validate
│   └── session/             # Session store, stroke capture, conversion scheduler, settings and label rules, hit testing
└── ui/                      # DOM and Canvas; thin, covered by end-to-end tests
    ├── canvas/              # Two-layer renderer, pointer input, label editor
    ├── panels/              # Toolbar, Mermaid text and preview, settings, status
    ├── io/                  # File save and open, clipboard, preference storage
    └── app.ts               # Wiring, keyboard shortcuts, unsaved-changes guard

tests/
├── unit/                    # Mirrors src/core, plus unit/ui for src/ui (jsdom)
├── property/                # fast-check: history, persistence, generator validity
├── support/                 # Seeded hand-drawing simulator, builders, fast-check arbitraries
├── corpus/                  # Labelled sketches, baseline, accuracy runner
├── perf/                    # Performance budget runner (PB-2), a plain Node script
└── e2e/                     # Playwright flows and in-browser timing

scripts/
├── generate-corpus.ts       # Seeded generator for the synthetic part of the corpus
├── update-baseline.ts       # Records the corpus accuracy as the new committed baseline
└── check-licenses.ts        # Fails on a shipped dependency with an incompatible license

docs/
└── file-format.md           # Published description of the saved-result format

.github/workflows/ci.yml     # Runs every quality gate
```

**Structure Decision**: a single project. There is no backend, so the web-application split does not apply. The one structural rule is the boundary between `src/core` (pure logic, no DOM, mutation-tested) and `src/ui` (DOM and Canvas, kept thin). That boundary is what Principle VII requires, and a lint rule forbids `src/core` from importing `src/ui` or using DOM globals. Each folder under `src/core` has an `index.ts` that is its public interface.

## Quality Gates

Each gate is one npm script, and CI runs all of them (constitution, Development Workflow and Quality Gates).

| Gate | Script | Fails when |
| --- | --- | --- |
| 1. Static checks | `npm run lint` (ESLint `--max-warnings 0`, Prettier check) and `npm run typecheck` | any warning or error |
| 2. Unit and property tests | `npm test` | any test fails |
| 3. Mutation score | `npm run mutation` | score for `src/core` below 80 |
| 4. Accuracy corpus | `npm run accuracy` | exact-match rate below 90%, below the committed baseline, or any output invalid |
| 5. Performance budgets | `npm run perf` and the timing specs in `npm run e2e` | a budget in the table above is exceeded |
| End-to-end flows | `npm run e2e` | any acceptance flow fails |
| Dependency licenses | `npm run licenses` | a dependency that ships with the app has a license that is not MIT-compatible, or a package listed as not shipped is found in the build (run after `npm run build`) |

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Principle IV: the rendered preview is produced by Mermaid's library on the main thread, so a stroke that begins while a preview render is running can be delayed by up to the render time (PB-4). | FR-019 requires a rendered preview, and Mermaid's renderer needs the page's DOM, so it cannot run in a worker. | Dropping the preview fails FR-019. Rendering in an isolated frame or process is not portable across the target browsers. Mitigation instead: the preview render starts only 400 ms after the sketch has settled (no stroke in progress and no conversion waiting for the pause), a pending render is cancelled when a stroke begins, and stroke points are never lost (only their display is delayed). Holding the render until the pending conversion has run also keeps a render from delaying that conversion (PB-3). The spec states this limitation (FR-019, SC-007, Assumptions) so that it is approved knowingly. Recognition, conversion and Mermaid text are unaffected and meet PB-1 to PB-3. |
