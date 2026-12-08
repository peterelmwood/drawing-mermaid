---

description: "Task list for the baseline sketch-to-Mermaid converter"
---

# Tasks: Baseline Sketch-to-Mermaid Converter

**Input**: Design documents from `/specs/001-sketch-to-mermaid/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included. The constitution (Principle VI) requires every behavior change to ship with unit tests in the same change, and mutation testing of core logic. Every task that adds behavior therefore names its unit test file, for `src/ui` as well as `src/core`, and the task is not done until those tests pass.

**Organization**: Tasks are grouped by user story so each story can be implemented and tested on its own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1 to US5)
- Field rules are cited as `data-model.md` `Entity.field`; the data model is the source of truth and its rules are not repeated here

## Path Conventions

Single project: `src/core` (UI-free logic), `src/ui` (DOM and Canvas), `tests/` at the repository root, as laid out in plan.md. Each folder under `src/core` exposes its public interface through its `index.ts`; a task that adds something other modules use also exports it there.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization and the automation that enforces the quality gates

- [X] T001 Initialize the npm project in `package.json` (private, ES modules, Node 24 engine) with scripts `dev`, `build`, `preview`, `lint`, `typecheck`, `test`, `mutation`, `accuracy`, `perf`, `e2e`, `licenses`, `check` and `corpus:generate`; install runtime dependencies `mermaid` and `zod` and dev dependencies `typescript@~6.0`, `vite`, `vitest`, `jsdom`, `fast-check`, `@stryker-mutator/core`, `@stryker-mutator/vitest-runner`, `@stryker-mutator/typescript-checker`, `eslint`, `typescript-eslint`, `prettier`, `@playwright/test`, `tsx`; add `tsconfig.json` (strict, no unchecked indexed access, bundler resolution), `vite.config.ts`, a minimal `index.html` and `src/main.ts`, and the directory tree from plan.md
- [X] T002 [P] Configure static checks in `eslint.config.js` (typescript-eslint strict type-checked rules, zero warnings; files under `src/core` may not import from `src/ui` or use DOM globals; files under `src/ui` may import from `src/core` only through a module's `index.ts`) and `.prettierrc.json` with `.prettierignore`
- [X] T003 [P] Configure Vitest in `vitest.config.ts` (includes `tests/unit` and `tests/property`, with the jsdom environment for `tests/unit/ui` and for tests that load Mermaid) and a second config `vitest.gates.config.ts` (includes `tests/corpus/*.gate.ts` and `tests/perf/*.gate.ts`) used by the `accuracy` and `perf` scripts
- [X] T004 [P] Configure StrykerJS in `stryker.config.mjs`: mutate `src/core/**/*.ts`, Vitest runner, TypeScript checker, incremental mode, thresholds with `break: 80`
- [X] T005 [P] Configure Playwright in `playwright.config.ts` (Chromium, Firefox, WebKit; starts the Vite preview server) and add a smoke spec in `tests/e2e/smoke.spec.ts` that loads the app without console errors
- [X] T006 [P] Write the dependency license check in `scripts/check-licenses.ts` (production dependencies including transitive ones, MIT-compatible allow-list, fails on anything else) per research R9
- [X] T007 Add the CI workflow in `.github/workflows/ci.yml` that runs every gate from plan.md Quality Gates on pushes and pull requests

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The model, geometry, session and page shell that every story builds on

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T008 [P] Implement point and bounds helpers (distance, bounds of points, grow, contains, center) in `src/core/geometry/point.ts` and `src/core/geometry/bounds.ts`, exported from `src/core/geometry/index.ts`, with unit tests in `tests/unit/geometry/point.test.ts` and `tests/unit/geometry/bounds.test.ts`
- [X] T009 [P] Implement path helpers (path length, even resampling, turn angle at a point, simplification) in `src/core/geometry/path.ts`, with unit tests in `tests/unit/geometry/path.test.ts`
- [X] T010 [P] Define the model types in `src/core/model/types.ts`, exported from `src/core/model/index.ts`, for the entities in data-model.md: `Point.x`, `Point.y`, `Point.t`, `Stroke.id`, `Stroke.points`, `Stroke.held`, `Node.id`, `Node.shape`, `Node.bounds`, `Node.label`, `Node.strokeIds`, `Connection.id`, `Connection.from`, `Connection.to`, `Connection.direction`, `Connection.label`, `Connection.path`, `Connection.strokeIds`, `Conversion.id`, `Conversion.strokeIds`, `Conversion.nodeIds`, `Conversion.connectionIds`, `Document.strokes`, `Document.nodes`, `Document.connections`, `Document.conversions`, `Document.nextIds`, `History.undo`, `History.redo`, and the `Command` union
- [X] T011 Implement id helpers (format, parse, number of an id, placeholder name `Node <N>`) in `src/core/model/ids.ts` following data-model.md `Stroke.id`, `Node.id`, `Connection.id`, `Conversion.id`, with unit tests in `tests/unit/model/ids.test.ts`
- [X] T012 Implement the empty document, stroke-state queries (converted, held, eligible) and `validateDocument` enforcing invariants 1 to 7 of data-model.md (covering `Document.nextIds`, `Stroke.points`, `Node.bounds`, `Node.strokeIds`, `Connection.from`, `Connection.to`, `Connection.path`, `Conversion.strokeIds`) in `src/core/model/document.ts`, with unit tests in `tests/unit/model/document.test.ts`
- [X] T013 Implement the command framework with `apply` for `addStroke` (result type that returns an error value on unmet preconditions) in `src/core/model/commands.ts` and `perform` (push on `History.undo`, empty `History.redo`) in `src/core/model/history.ts` per data-model.md Command and History, with unit tests in `tests/unit/model/commands.test.ts` and `tests/unit/model/history.test.ts` (FR-002)
- [X] T014 Implement the session store in `src/core/session/session.ts`, exported from `src/core/session/index.ts`: holds data-model.md `Session.document`, `Session.history` and `Session.dirty`, exposes `addStroke`, a change subscription, and derived `canUndo` and `canRedo`; with unit tests in `tests/unit/session/session.test.ts`
- [X] T015 [P] Define settings defaults and the `Settings` type (data-model.md `Settings.pauseMs` default) in `src/core/session/settings.ts`, with unit tests in `tests/unit/session/settings.test.ts`
- [X] T016 [P] Build the seeded hand-drawing simulator in `tests/support/sketch.ts` (rectangle, rounded rectangle, diamond, circle, line, arrow with same-stroke or separate head, scribble; options for jitter, overshoot, gap, multi-stroke, speed) and document builders in `tests/support/builders.ts`, with unit tests in `tests/unit/support/sketch.test.ts` proving the same seed gives the same strokes
- [X] T017 Build the page shell: regions and controls with the test ids and accessible names from contracts/ui-contract.md in `index.html`, layout in `src/styles.css`, the status live region in `src/ui/panels/status.ts`, and session wiring in `src/ui/app.ts` and `src/main.ts`; with unit tests in `tests/unit/ui/status.test.ts`, and extend `tests/e2e/smoke.spec.ts` to find every region and control

**Checkpoint**: The app loads, shows its regions, and the core model is tested. Stories can begin.

---

## Phase 3: User Story 1 - Draw a diagram and get Mermaid automatically (Priority: P1) 🎯 MVP

**Goal**: Draw shapes and arrows; after a pause they become tidy elements and the Mermaid text and preview appear and can be copied.

**Independent Test**: With default settings, draw two shapes and an arrow between them, stop drawing, and confirm a correct Mermaid flowchart appears and can be copied.

### Drawing

- [X] T018 [US1] Implement stroke capture as a pure state machine in `src/core/session/stroke-capture.ts` (begin, move and end for a pointer id; other pointers ignored while a stroke is in progress; no stroke for total movement under the tap threshold; points recorded per data-model.md `Stroke.points` and `Point.t`), with unit tests in `tests/unit/session/stroke-capture.test.ts` (FR-002, FR-004, FR-005)
- [X] T019 [US1] Implement the two-layer canvas renderer in `src/ui/canvas/renderer.ts`, drawing through a small drawing-context interface: a document layer redrawn only on change (sketch ink for unconverted strokes, tidy shapes in `Node.bounds`, connections along `Connection.path` with arrowheads per `Connection.direction`, node labels or placeholders) and an active layer that draws only the newest stroke segment; with unit tests using a recording context in `tests/unit/ui/renderer.test.ts` (FR-003, FR-016, research R8)
- [X] T020 [US1] Implement pointer input in `src/ui/canvas/pointer-input.ts`: mouse, touch and pen via pointer events with pointer capture and coalesced events, feeding `stroke-capture` and the active layer, no page scroll while drawing, and calling the session's `addStroke` on stroke end; with unit tests in `tests/unit/ui/pointer-input.test.ts` (FR-001, FR-003)

### Recognition (core)

- [X] T021 [P] [US1] Define every recognition threshold and exponent band from research R2 to R4 as named constants in `src/core/recognition/thresholds.ts`
- [X] T022 [P] [US1] Implement the superellipse exponent fit and shape classification (closure, minimum size, best deviation, bands with dead zones mapping to data-model.md `Node.shape`) in `src/core/recognition/shape-fit.ts`, with unit tests in `tests/unit/recognition/shape-fit.test.ts` covering ideal shapes at exact exponents, each band edge, open and tiny outlines, and scribbles (FR-010, FR-014)
- [X] T023 [P] [US1] Implement outline assembly from one or several strokes (endpoint chaining, deterministic order) in `src/core/recognition/outlines.ts`, with unit tests in `tests/unit/recognition/outlines.test.ts` (FR-011, research R3)
- [X] T024 [P] [US1] Implement arrowhead detection (same-stroke sharp turn, separate short strokes near a shaft end) in `src/core/recognition/arrowheads.ts`, with unit tests in `tests/unit/recognition/arrowheads.test.ts` (FR-012, research R4)
- [X] T025 [US1] Implement connection recognition (end attachment to existing and same-pass nodes, direction, `Connection.from`, `Connection.to`, `Connection.path`, `Connection.strokeIds`; reject loose ends and self-links) in `src/core/recognition/connections.ts`, with unit tests in `tests/unit/recognition/connections.test.ts` (FR-012, FR-013, FR-015)
- [X] T026 [US1] Implement `recognize(document)` in `src/core/recognition/recognize.ts`, exported from `src/core/recognition/index.ts`: consider all eligible strokes, build outlines, classify, apply the enclosure rule, recognize connections, assign ids from `Document.nextIds`, and return a `convert` command with its `Conversion.strokeIds`, `Conversion.nodeIds` and `Conversion.connectionIds`, or nothing when nothing is recognized; with unit tests in `tests/unit/recognition/recognize.test.ts` covering FR-008, FR-009, FR-014, FR-015, FR-017, FR-018 and the three-sides-then-fourth scenario
- [X] T027 [US1] Add `apply` for the `convert` command in `src/core/model/commands.ts` (adds elements and conversion, advances counters, result passes `validateDocument`) and a session method `convert()` that runs `recognize` and performs the command in `src/core/session/session.ts`, extending `tests/unit/model/commands.test.ts` and `tests/unit/session/session.test.ts` (FR-017, FR-018)

### Automatic conversion

- [X] T028 [US1] Implement the conversion scheduler state machine from data-model.md (Idle, Drawing, Waiting; injected timer functions; never fires while drawing; a new stroke restarts the wait) in `src/core/session/scheduler.ts`, with unit tests using fake timers in `tests/unit/session/scheduler.test.ts` (FR-006, FR-007)
- [X] T029 [US1] Wire pointer input, scheduler and session together in `src/ui/app.ts` using the default from `src/core/session/settings.ts`, and announce each conversion in the status region as specified in contracts/ui-contract.md; with unit tests in `tests/unit/ui/app.test.ts`

### Mermaid output

- [X] T030 [P] [US1] Implement label escaping per contracts/mermaid-output.md in `src/core/mermaid/escape.ts`, with unit tests in `tests/unit/mermaid/escape.test.ts` covering every example in the contract and every printable ASCII character (FR-027)
- [X] T031 [P] [US1] Implement flow direction per contracts/mermaid-output.md in `src/core/mermaid/direction.ts`, with unit tests in `tests/unit/mermaid/direction.test.ts` (FR-021)
- [X] T032 [US1] Implement the text generator per contracts/mermaid-output.md (node lines by `Node.shape`, connection lines by `Connection.direction`, `Node.label` or placeholder, `Connection.label`, nothing for an empty diagram) in `src/core/mermaid/generate.ts`, exported from `src/core/mermaid/index.ts`, with unit tests in `tests/unit/mermaid/generate.test.ts` reproducing the contract's example exactly (FR-020, FR-022, FR-024, FR-025)
- [X] T033 [US1] Create session generators for fast-check in `tests/support/arbitraries.ts` (valid sessions built by performing random sequences of the commands that exist so far) and add the validity tests in `tests/property/mermaid-validity.property.test.ts`: for generated documents and labels, Mermaid's `parse` accepts the generated text (FR-020, FR-027)
- [X] T034 [US1] Implement the Mermaid panel in `src/ui/panels/mermaid-panel.ts` (text updated immediately, or guidance when nothing is converted) and the preview in `src/ui/panels/preview.ts` (Mermaid loaded as its own chunk in the background once the page is idle, strict security level, render requested 400 ms after a change, never started and always cancelled while a stroke is in progress, failure message from contracts/ui-contract.md); with unit tests using fake timers and an injected render function in `tests/unit/ui/mermaid-panel.test.ts` and `tests/unit/ui/preview.test.ts` (FR-019, FR-024, research R8)
- [X] T035 [P] [US1] Implement copy to clipboard with success and failure messages in `src/ui/io/clipboard.ts` and bind the `copy` button, disabled when nothing is converted; with unit tests in `tests/unit/ui/clipboard.test.ts` (FR-023)

### Accuracy, performance and acceptance

- [X] T036 [US1] Write the corpus generator in `scripts/generate-corpus.ts` (uses `tests/support/sketch.ts` with fixed seeds) and generate at least 40 labelled sketches into `tests/corpus/sketches/`, covering every shape, single- and multi-stroke outlines, each connection direction, same-stroke and separate arrowheads, and the not-converted cases from the spec's edge cases; each sketch's expected Mermaid text is written from the diagram the generator intended to draw, never from the recognizer's output
- [X] T037 [US1] Implement the accuracy gate in `tests/corpus/accuracy.gate.ts` with the committed baseline `tests/corpus/baseline.json`: exact-match rate at least 90% and not below the baseline, every output accepted by Mermaid's `parse`, and no stroke missing from any result (SC-002, SC-003); tune `src/core/recognition/thresholds.ts` until it passes
- [X] T038 [P] [US1] Implement the conversion-pass budget gate PB-2 in `tests/perf/conversion.gate.ts` (500 eligible strokes, 100 existing elements, median of 30 runs) (SC-006)
- [X] T039 [US1] Add end-to-end specs for the eight acceptance scenarios of User Story 1 in `tests/e2e/draw-convert.spec.ts`, with a pointer-drawing helper in `tests/e2e/support/draw.ts`
- [X] T040 [US1] Add in-browser budget specs PB-1, PB-3 and PB-4, run in Chromium only, in `tests/e2e/performance.spec.ts` using a 500-stroke, 100-element fixture (SC-006, SC-007)

**Checkpoint**: User Story 1 works on its own: draw, pause, see and copy correct Mermaid.

---

## Phase 4: User Story 2 - Undo a conversion back to the sketch, and redo (Priority: P2)

**Goal**: Undo returns a conversion to exactly the strokes that were drawn; redo restores exactly what was undone.

**Independent Test**: Draw a shape, let it convert, undo, and confirm the original strokes are back and the node is gone from the Mermaid output; redo and confirm the node is back exactly as it was.

- [X] T041 [US2] Add `revert` for `addStroke` and `convert` in `src/core/model/commands.ts` (reverting a conversion removes its elements and sets data-model.md `Stroke.held`; applying it again clears the hold and restores identical elements and `Document.nextIds`), extending `tests/unit/model/commands.test.ts` (FR-030, FR-032, FR-034)
- [X] T042 [US2] Implement `undo` and `redo` over `History.undo` and `History.redo` in `src/core/model/history.ts`, extending `tests/unit/model/history.test.ts` (FR-029, FR-031, FR-033)
- [X] T043 [US2] Add `undo()` and `redo()` to the session in `src/core/session/session.ts` and scheduler cancellation on undo and redo in `src/core/session/scheduler.ts`, extending their unit tests (FR-035, FR-036)
- [X] T044 [US2] Confirm held strokes are excluded from recognition, with a unit test in `tests/unit/recognition/recognize.test.ts` for "undo a conversion, draw more, pause: held strokes stay as sketch" (FR-034)
- [X] T045 [P] [US2] Extend `tests/support/arbitraries.ts` with undo and redo steps and add the history law tests from data-model.md in `tests/property/history.property.test.ts`: redo after undo restores the same document, undo of a conversion restores identical strokes, the stroke set changes only through `addStroke`, and reverting all history reaches the empty document (SC-003, SC-004)
- [X] T046 [US2] Bind the `undo` and `redo` buttons (disabled when unavailable) in `src/ui/panels/toolbar.ts` and the keyboard shortcuts from contracts/ui-contract.md in `src/ui/app.ts`; with unit tests in `tests/unit/ui/toolbar.test.ts` and `tests/unit/ui/app.test.ts` (FR-036, FR-047)
- [X] T047 [US2] Add end-to-end specs for the seven acceptance scenarios of User Story 2 in `tests/e2e/undo-redo.spec.ts`

**Checkpoint**: User Stories 1 and 2 both work.

---

## Phase 5: User Story 3 - Name nodes and connections by typing (Priority: P3)

**Goal**: Double-click a converted node or connection and type its label; the Mermaid output follows.

**Independent Test**: Convert two shapes and an arrow, double-click each and type a label, and confirm the canvas and the Mermaid output show the typed labels.

- [X] T048 [P] [US3] Implement label rules in `src/core/session/labels.ts` (normalize typed text to data-model.md `Node.label` and `Connection.label`: trimmed, single line, length limit, empty becomes no label), with unit tests in `tests/unit/session/labels.test.ts` (FR-027, FR-028)
- [X] T049 [P] [US3] Implement hit testing in `src/core/session/hit-test.ts` (topmost node whose `Node.bounds` contains a point, else nearest connection within tolerance of its `Connection.path`, else nothing), with unit tests in `tests/unit/session/hit-test.test.ts`
- [X] T050 [US3] Add the `setLabel` command (`apply` and `revert`) in `src/core/model/commands.ts` and a session method `setLabel(elementId, text)` that does nothing for an unchanged label in `src/core/session/session.ts`, extending their unit tests, `tests/support/arbitraries.ts` and the laws in `tests/property/history.property.test.ts` (FR-026, FR-029)
- [X] T051 [US3] Implement the label editor overlay in `src/ui/canvas/label-editor.ts` per contracts/ui-contract.md (double-click or double-tap, text selected, Enter confirms, Escape cancels, click elsewhere confirms, 100-character limit, shortcuts suppressed while typing) and wire it in `src/ui/app.ts`; with unit tests in `tests/unit/ui/label-editor.test.ts` (FR-026)
- [X] T052 [US3] Add end-to-end specs for the six acceptance scenarios of User Story 3 in `tests/e2e/labels.spec.ts`, including a label with quotes and brackets displayed as typed in the preview (FR-027)

**Checkpoint**: User Stories 1 to 3 work.

---

## Phase 6: User Story 4 - Save a result and reopen it later (Priority: P4)

**Goal**: Save everything to a file; reopen it with the sketch, diagram, labels, Mermaid output and undo history intact.

**Independent Test**: Build a diagram, save it, start a new drawing, reopen the file, and confirm everything matches what was saved, including the ability to undo a conversion.

- [X] T053 [P] [US4] Define the version 1 zod schema for the file in `src/core/persistence/schema.ts` exactly as contracts/saved-result-format.md describes (strict objects, no unknown fields; field rules from data-model.md `Point.t`, `Stroke.points`, `Node.shape`, `Node.label`, `Connection.direction`, `Connection.label`, `Conversion.nodeIds`, `Conversion.connectionIds`, `Document.nextIds`), with unit tests in `tests/unit/persistence/schema.test.ts`
- [X] T054 [US4] Implement `serialize(session)` in `src/core/persistence/serialize.ts`, exported from `src/core/persistence/index.ts` (format tag, version, Mermaid text, document, history), with unit tests in `tests/unit/persistence/serialize.test.ts` (FR-038, FR-039)
- [X] T055 [US4] Implement `parse(text)` in `src/core/persistence/parse.ts` running validation checks 0 to 6 of contracts/saved-result-format.md in order and returning either a session or a specific refusal reason, with unit tests in `tests/unit/persistence/parse.test.ts` covering each check, including an oversized file, a newer version and inconsistent history (FR-040, FR-041)
- [X] T056 [P] [US4] Add round-trip property tests in `tests/property/persistence.property.test.ts`: `parse(serialize(s))` equals `s` for generated sessions, and undo and redo behave identically before and after the round trip (SC-005)
- [X] T057 [US4] Add session methods `load(session)`, `reset()` and `markSaved()` managing data-model.md `Session.dirty` in `src/core/session/session.ts`, with scheduler cancellation on load and reset, extending their unit tests (FR-042, FR-043)
- [X] T058 [US4] Implement save (download as `drawing.dmd.json`) and open (file picker, refusal message in the status region, current drawing untouched) in `src/ui/io/files.ts`, and bind the `save`, `open` and `new` buttons and shortcuts in `src/ui/panels/toolbar.ts` and `src/ui/app.ts`; with unit tests in `tests/unit/ui/files.test.ts` and `tests/unit/ui/toolbar.test.ts` (FR-037, FR-040, FR-041, FR-043)
- [X] T059 [US4] Implement the unsaved-changes indicator, the confirmation before New and Open, and the leave-page warning in `src/ui/app.ts` per contracts/ui-contract.md; with unit tests in `tests/unit/ui/app.test.ts` (FR-042)
- [X] T060 [P] [US4] Publish the format description in `docs/file-format.md` from contracts/saved-result-format.md (FR-039)
- [X] T061 [US4] Add end-to-end specs for the five acceptance scenarios of User Story 4 in `tests/e2e/save-open.spec.ts` (download, reopen, undo after reopen, unsaved prompts, refused files)

**Checkpoint**: User Stories 1 to 4 work.

---

## Phase 7: User Story 5 - Choose how long the app waits before converting (Priority: P5)

**Goal**: Change the pause duration; it applies at once and is remembered on the device.

**Independent Test**: Change the pause duration, draw a shape, and confirm conversion happens after the new duration; reload and confirm the setting was remembered.

- [X] T062 [US5] Implement pause-duration validation and conversion between seconds and data-model.md `Settings.pauseMs` (range, 0.1-second steps, rejection that keeps the previous value) in `src/core/session/settings.ts`, extending `tests/unit/session/settings.test.ts` (FR-044, FR-046)
- [X] T063 [P] [US5] Implement preference storage in `src/ui/io/preferences.ts` (one `localStorage` key, invalid or missing stored value falls back to the default, storage failures ignored); with unit tests in `tests/unit/ui/preferences.test.ts` (FR-045)
- [X] T064 [US5] Implement the pause-duration control in `src/ui/panels/settings-control.ts` per contracts/ui-contract.md and make the scheduler use the current value for the next wait in `src/core/session/scheduler.ts` and `src/ui/app.ts`; with unit tests in `tests/unit/ui/settings-control.test.ts` and extending `tests/unit/session/scheduler.test.ts` (FR-045, FR-046)
- [X] T065 [US5] Add end-to-end specs for the four acceptance scenarios of User Story 5 in `tests/e2e/pause-duration.spec.ts`

**Checkpoint**: All five user stories work.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Whole-product checks and the final gate run

- [X] T066 [P] Add a keyboard-only end-to-end spec in `tests/e2e/keyboard.spec.ts` proving every non-drawing command can be completed without a pointer (FR-047, SC-008)
- [X] T067 [P] Add an end-to-end spec in `tests/e2e/offline.spec.ts` asserting the app makes no network request outside its own origin and, once the page and its preview chunk have loaded, works with the network disabled (FR-049)
- [X] T068 [P] Add an end-to-end spec in `tests/e2e/resilience.spec.ts` for window resize keeping all strokes and elements, the first-use flow of SC-001 with default settings, and every message in contracts/ui-contract.md being plain language with a next step (FR-048)
- [X] T069 Run `npm run mutation`; kill surviving mutants in `src/core` with new or stronger tests under `tests/unit/`, or silence a proven-equivalent mutant with a `// Stryker disable next-line <mutator>: <reason>` comment at that line, until the score is at least 80 (constitution Principle VI)
- [X] T070 [P] Update `README.md`: status, how to run, the quality-gate commands, and a link to `docs/file-format.md`
- [X] T071 Run every gate (`npm run check`, `npm run accuracy`, `npm run perf`, `npm run licenses`, `npm run e2e`) and the manual scenarios in `specs/001-sketch-to-mermaid/quickstart.md`; fix whatever fails

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies
- **Foundational (Phase 2)**: depends on Setup; blocks every user story
- **User Story 1 (Phase 3)**: depends on Foundational
- **User Story 2 (Phase 4)**: depends on User Story 1 (it undoes conversions)
- **User Story 3 (Phase 5)**: depends on User Story 1 (it labels converted elements); its undo scenario also needs User Story 2
- **User Story 4 (Phase 6)**: depends on User Stories 1 and 2 (it saves conversions and history); labels are saved if User Story 3 is present
- **User Story 5 (Phase 7)**: depends on User Story 1 (it tunes the scheduler)
- **Polish (Phase 8)**: depends on all stories

Each story is testable on its own once the stories it depends on are in place. User Story 1 is the only one with no story dependencies, which is why it is the MVP.

### Within Each User Story

- Core modules before the UI that uses them
- `src/core/model/commands.ts`, `src/core/session/session.ts`, `src/ui/app.ts`, `src/ui/panels/toolbar.ts` and `tests/support/arbitraries.ts` are edited by several tasks; those tasks run one after another
- A task is complete only when its named tests pass and static checks are clean

### Parallel Opportunities

- Setup: T002 to T006 after T001; T007 last
- Foundational: T008, T009, T010, T015, T016 together; then T011 to T014 in order; T017 alongside
- User Story 1: T021 to T024 together; T030 and T031 together; T035 and T038 alongside other work
- User Story 3: T048 and T049 together
- User Story 4: T053, T056 (once T054 and T055 exist) and T060
- Polish: T066, T067, T068 and T070 together

---

## Parallel Example: User Story 1

```text
# Recognition building blocks, each in its own file:
Task: "T022 Superellipse exponent fit in src/core/recognition/shape-fit.ts"
Task: "T023 Outline assembly in src/core/recognition/outlines.ts"
Task: "T024 Arrowhead detection in src/core/recognition/arrowheads.ts"

# Mermaid text building blocks:
Task: "T030 Label escaping in src/core/mermaid/escape.ts"
Task: "T031 Flow direction in src/core/mermaid/direction.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational
3. Complete Phase 3: User Story 1
4. **Stop and validate**: run quickstart scenario 1 and the gates
5. The app is already useful: draw, pause, copy Mermaid

### Incremental Delivery

1. Setup and Foundational: the page loads and the model is tested
2. User Story 1: the MVP
3. User Story 2: conversions become safely reversible
4. User Story 3: output carries real labels
5. User Story 4: work can be kept
6. User Story 5: the pause can be tuned
7. Polish: whole-product checks and the final gate run

---

## Notes

- [P] tasks touch different files and have no unmet dependencies
- Every task that adds behavior ships its unit tests in the same change (constitution Principle VI)
- Commit after each task or logical group
- Stop at any checkpoint to validate a story on its own
