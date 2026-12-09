---

description: "Task list for closing the recognition gaps of the sketch-to-Mermaid converter"
---

# Tasks: Close the Recognition Gaps

**Input**: Design documents from `/specs/002-recognition-gaps/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included. The constitution (Principle VI) requires every behavior change to ship with unit tests in the same change, and mutation testing of core logic. Every task that adds behavior names its unit test file, and the task is not done until those tests pass and `npm run lint` and `npm run typecheck` are clean.

**Organization**: Tasks are grouped by user story so each story can be implemented and tested on its own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1 to US4)
- Field rules are cited as `data-model.md` `Entity.field`; the data model of this feature (and, for unchanged fields, of 001) is the source of truth and its rules are not repeated here
- "R11" to "R17" are sections of research.md

## Path Conventions

Single project, as in 001: `src/core` (UI-free logic), `src/ui` (DOM and Canvas), `tests/` at the repository root. Each folder under `src/core` exposes its public interface through its `index.ts`; a task that adds something other modules use also exports it there. Every number that recognition depends on is a named, documented constant in `src/core/recognition/thresholds.ts`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Capture the first version's behavior before anything changes, so that the two compatibility promises (FR-071, FR-074) are checked by automation

- [X] T001 Write the version 1 file fixtures into `tests/fixtures/v1/` **before any file under `src/` is changed**: with a one-off script that is not committed, use the unchanged serializer to save the complete example of `docs/file-format.md` and results built from at least 20 sketches of `tests/corpus/sketches/`, chosen and extended (labels set, one conversion undone, one stroke undone and left in redo) so that together they cover every shape, every connection direction, a multi-pass drawing, labels on a node and on a connection, held strokes, non-empty undo and redo stacks, and (from `late-arrowhead-1`) a converted link with an arrowhead that the first version left on it as ink (R15, SC-013); add `tests/fixtures/v1/README.md` stating the commit they were written at (`6e7f9b4`) and what each file covers
- [X] T002 [P] Make "no sketch is lost" a gate (FR-074, R16): record the names of the matching sketches as `matchedNames` in `tests/corpus/baseline.json`; make `tests/corpus/accuracy.gate.ts` fail when a recorded name no longer matches; make `scripts/update-baseline.ts` write the names and refuse to drop one unless it is in an explicit `RELABELLED` list in that script (empty for now); run `npm run accuracy:baseline` on the unchanged recognition so that the 107 matching names are recorded
- [X] T003 Teach the accuracy gate about this feature's groups (SC-010, SC-011), after T002 because both change `tests/corpus/accuracy.gate.ts`: a sketch file may carry an optional `group` (`late-arrowhead`, `polygon`, `overdrawn`, `rotation`), written by `scripts/generate-corpus.ts` from an optional field of a scene in `tests/support/scene.ts` and only when set, so existing sketch files do not change; in `tests/corpus/accuracy.gate.ts` add tests, skipped while no sketch has a group, that each group has at least 6 sketches, that at least 90% of the grouped sketches match, that the whole set has at least 138 sketches with at least 95% matching, and that no sketch whose name starts with `triangle`, `star`, `pentagon`, `heptagon` or `octagon` produces a node

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The model, the saved-file format, the Mermaid text and the canvas can express a hexagon node and an amended connection. Nothing recognizes either yet.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T004 [P] Extend the hand-drawing simulator in `tests/support/sketch.ts` (R16): `sketchPolygon` for any list of corners with the existing hand options; `sketchHexagon` for a box (flat, with the inset as an option) and for a regular hexagon with a point at the top; a hand option that draws one named side of a multi-stroke outline a second time as an extra stroke; with unit tests in `tests/unit/support/sketch.test.ts` (same seed gives the same strokes; stroke counts; the retraced stroke lies on its side)
- [X] T005 Add the hexagon as a node shape everywhere shapes are enumerated, per data-model.md `Node.shape`: the type in `src/core/model/types.ts`; the allowed list in `src/core/model/document.ts`; the bracket pair of contracts/mermaid-output.md in `src/core/mermaid/generate.ts`; the inside test for the tidy hexagon of contracts/ui-contract.md in `src/core/session/tidy.ts`; drawing the tidy hexagon and its label width in `src/ui/canvas/renderer.ts`; the bracket pair, the edge point and the drawing of a hexagon node (using T004) in `tests/support/scene.ts`; with unit tests in `tests/unit/model/document.test.ts`, `tests/unit/mermaid/generate.test.ts`, `tests/unit/session/tidy.test.ts`, `tests/unit/session/hit-test.test.ts` and `tests/unit/ui/renderer.test.ts`, and a hexagon node added to the generated documents of `tests/property/mermaid-validity.property.test.ts` so that Mermaid's parser accepts the hexagon line for every label (FR-058, FR-059, FR-060)
- [X] T006 Add the amendment types in `src/core/model/types.ts`, exported from `src/core/model/index.ts`, per data-model.md `ConnectionAmendment.before`, `ConnectionAmendment.after`, `Conversion.amendedConnectionIds` and the `amendments` payload of the `convert` Command; give every place that builds a conversion or a `convert` command the two new fields as empty lists (`src/core/recognition/recognize.ts`, `tests/support/builders.ts`, `tests/support/arbitraries.ts`, and test files that build them by hand) so that the type check passes with no behavior changed
- [X] T007 Replace invariant 4 by invariants 4a to 4d of data-model.md (Document, changed invariants; covering `Conversion.strokeIds` and `Conversion.amendedConnectionIds`) in `validateDocument` in `src/core/model/document.ts`, including "creates or amends at least one element", with unit tests in `tests/unit/model/document.test.ts` (one refusal case per invariant; a document of the first version passes)
- [X] T008 Apply and revert amendments in the `convert` command in `src/core/model/commands.ts` per data-model.md Command (changed) and the rules of `ConnectionAmendment.before` and `ConnectionAmendment.after` (rules 1 to 5), keeping each amended connection in its position; with unit tests in `tests/unit/model/commands.test.ts` (each rule refused when broken; apply then revert restores the connection and holds the added strokes; apply again restores the amended connection; a conversion that only amends) and in `tests/unit/model/history.test.ts` (undo and redo of an amending conversion; a history with amendments is consistent with its document) (FR-052, FR-054, FR-055)
- [X] T009 Implement saved-result format version 2 per contracts/saved-result-format.md in `src/core/persistence/schema.ts` (the version 1 schema kept unchanged for reading; the version 2 schema with `hexagon`, `amendedConnectionIds` and `amendments`), `src/core/persistence/parse.ts` (versions 1 and 2 accepted; a version 1 result upgraded in memory with the two empty lists; newer versions refused as before) and `src/core/persistence/serialize.ts` (writes version 2); with unit tests in `tests/unit/persistence/schema.test.ts`, `parse.test.ts` and `serialize.test.ts` (a version 1 file with version 2 content is refused; a version 3 file gets the newer-version message), and a new `tests/unit/persistence/v1-fixtures.test.ts` that opens every file of `tests/fixtures/v1/` and requires the document and history stored in the file, plus the two empty lists, and nothing else (FR-071, FR-072, SC-013)
- [X] T010 [P] Generate amendments and hexagon nodes in the random sessions of `tests/support/arbitraries.ts`, and add to `tests/property/history.property.test.ts` the law that an amendment never changes the number or order of connections nor any connection's id or label; confirm that the existing laws of `tests/property/history.property.test.ts` and `tests/property/persistence.property.test.ts`, the law that the set of stroke ids only changes through `addStroke` among them, now run over such sessions (SC-012, FR-052, FR-075)
- [X] T011 [P] Rewrite `docs/file-format.md` to describe version 2 in full (hexagon; data-model.md `Node.bounds` and `Node.strokeIds` as changed; `Conversion.strokeIds` and `Conversion.amendedConnectionIds`; the `amendments` of `convert`; invariants 4a to 4d; a section on how a version 1 file is read; the complete example extended with a late arrowhead and a hexagon; the Versioning section) per contracts/saved-result-format.md (FR-072)

**Checkpoint**: All gates pass with no user-visible change except that saved files are version 2. Stories can begin.

---

## Phase 3: User Story 1 - Add an arrowhead to a line that was already converted (Priority: P1) 🎯 MVP

**Goal**: An arrowhead drawn on a converted line joins that connection at the next conversion, as part of one undoable step.

**Independent Test**: Draw two shapes and a plain line, wait for the conversion, draw an arrowhead on one end, wait again: the same link is directed toward that end, the arrowhead's ink is gone, and one undo restores the plain link and the ink.

- [X] T012 [US1] Let arrowheads compete for the ends of existing connections in `src/core/recognition/connections.ts` (R11): `findConnections` also takes the existing connections and returns, besides the new connections, a found amendment for each existing connection that gained arrowhead strokes, saying at which end; the test for an arrowhead and its thresholds are unchanged (FR-050); a stroke goes to the end it passes nearest to, new lines before existing connections on a tie (FR-056); with unit tests in `tests/unit/recognition/connections.test.ts` (head at the `to` end, at the `from` end, at both; nearer of two links wins; too long, too far and not touching each stay unused; a stroke that is itself a line between two nodes is never a head; a second barb at an end that already has a head; a head at the end of a line that is not a connection, because it joins nothing or is held after an undo, changes nothing)
- [X] T013 [US1] Build amendments in `src/core/recognition/recognize.ts` (R11): for each found amendment, the connection after the change per data-model.md `ConnectionAmendment.after` (direction from which ends have arrowheads; `from`, `to` and `path` exchanged and reversed only for an undirected connection that gains a head at its `from` end; new strokes appended in drawing order per data-model.md `Connection.strokeIds`); the arrowhead strokes in data-model.md `Conversion.strokeIds`; `Conversion.amendedConnectionIds` in the order of the document's connections; a command is returned when a pass only amends (FR-055); with unit tests in `tests/unit/recognition/recognize.test.ts` (each row of the table in contracts/mermaid-output.md; label kept; amendment and new elements in one command; determinism) and in `tests/unit/session/session.test.ts` (convert, undo, convert again recognizes nothing because the head is held; redo restores the amended connection without calling the recognizer; the version 1 fixture with an arrowhead left as ink opens without converting anything, its next conversion amends the link, and one undo restores the link and the ink) (FR-051 to FR-054; spec edge case "Arrowhead left as ink by the first version")
- [X] T014 [P] [US1] Say when a connection was updated in the conversion message of `src/ui/messages.ts` per contracts/ui-contract.md (Conversion feedback), with unit tests in `tests/unit/ui/messages.test.ts` for each row of its table (FR-055)
- [X] T015 [US1] Add late arrowheads to the corpus (R16, FR-073): in `tests/support/scene.ts` a scene item for an arrowhead drawn in a later pass at a named end of an earlier link, which changes that link's expected direction and keeps its line in place, with unit tests in a new `tests/unit/support/scene.test.ts`; in `tests/corpus/scenes.ts` re-label `late-arrowhead` to expect a directed link and add scenes with `group: 'late-arrowhead'` for: head at the near end; head on the other end of a directed link; heads at both ends in one pause; a late second barb; a late head together with a new node; a short stroke near a link end that is too far to be a head (stays ink); add `late-arrowhead-1` and `late-arrowhead-2` to `RELABELLED` in `scripts/update-baseline.ts`; run `npm run corpus:generate` and confirm with `git diff --stat` that, of the existing files in `tests/corpus/sketches/`, only the two `late-arrowhead` files changed, and only in `expected` and `description`; `npm run accuracy` passes
- [X] T016 [P] [US1] Add the PB-2 case "late arrowheads on existing connections" (40 arrowheads drawn on connections of the 100-element drawing, among 500 eligible strokes) to `tests/support/large-drawing.ts` and `tests/perf/conversion.gate.ts`; `npm run perf` passes (SC-014)
- [X] T017 [US1] Add the late-arrowhead flow to a new `tests/e2e/recognition-gaps.spec.ts`, with any drawing helper it needs in `tests/e2e/support/draw.ts`: line, pause, arrowhead, pause gives `-->` and the status "Updated 1 connection."; undo gives `---` and the arrowhead's ink; a later conversion leaves it as ink; redo gives `-->`; save, new, reopen, undo gives `---` (acceptance scenarios 1, 5, 6, 7 and 8; SC-015)

**Checkpoint**: User Story 1 works end to end and every gate passes.

---

## Phase 4: User Story 2 - Draw a hexagon, and never get a wrong shape for another polygon (Priority: P2)

**Goal**: A six-sided outline becomes a hexagon node; any other polygon that is no known shape stays as ink instead of becoming a circle.

**Independent Test**: Draw a hexagon and pause: the Mermaid text has one hexagon node. Draw a pentagon and an octagon and pause: both stay as ink.

- [X] T018 [P] [US2] Implement the polygon reading in a new `src/core/recognition/polygon.ts` (R12, steps 1 to 3): corners (overshoot trimmed, 128 samples, simplification, merging, dropping shallow corners, refitting sides), straightness (mean and largest side roundness), residual, shortest-to-mean side ratio, whether all corners turn the same way, and the smallest turn; remembered per outline like the fit; its tolerances as named constants in `src/core/recognition/thresholds.ts`; with unit tests in a new `tests/unit/recognition/polygon.test.ts` on exact figures (regular polygons of 3 to 8 sides, flat and stretched hexagons, an exact circle and ellipse, a rounded rectangle, an L shape, an outline with an overshoot and one with a gap) and at the boundary of each constant
- [X] T019 [US2] Use the reading in `src/core/recognition/shape-fit.ts` per the verdict table of R12: hexagon when straight-sided with six outward corners; refusal with the new reason `polygon` when the polygon explains the outline clearly better than the exponent fit and the outline is straight-sided with five or more corners that turn about evenly (the row for three or four corners was dropped as unreachable, see R12); otherwise the first version's verdict unchanged; with unit tests in `tests/unit/recognition/shape-fit.test.ts` (each row of the table at its boundaries; hexagon at any angle; a trapezoid and a slanted parallelogram are never a circle; every outline the existing tests classify keeps its verdict) and in `tests/unit/recognition/recognize.test.ts` (a hexagon in one stroke and in three becomes a node with data-model.md `Node.shape` `hexagon`; a line attaches to it; a circle node made by an earlier conversion from a hexagon outline is left as it is by later passes) (FR-057, FR-061, FR-062)
- [X] T020 [US2] Add polygons to the corpus and tune (R12, R16, FR-073): in `tests/corpus/scenes.ts` add scenes with `group: 'polygon'` for a flat hexagon, a regular hexagon with a point at the top, a hexagon in three strokes, a hexagon with an arrow to another node, and, expected to stay as ink and holding nothing but the outline, scenes named `pentagon`, `heptagon` and `octagon` (the names the SC-011 test of T003 looks for) and a six-cornered L shape; run `npm run corpus:generate`; tune the constants of T018 and T019 in `src/core/recognition/thresholds.ts`, updating the boundary tests with them, until `npm run accuracy` passes with no recorded sketch lost (FR-074), no node from a refused polygon (SC-011), and at least 90% of the group matching (SC-010); record in research.md R12 the values that were kept where they differ from the starting values
- [X] T021 [US2] Add the hexagon flow to `tests/e2e/recognition-gaps.spec.ts`: a drawn hexagon gives `{{` in the text and a hexagon in the preview; a drawn octagon leaves the text unchanged and its ink on the canvas; label the hexagon, undo and redo; save, new, reopen (acceptance scenarios 1, 4, 6 and 7)

**Checkpoint**: User Story 2 works end to end and every gate passes.

---

## Phase 5: User Story 3 - Go over a side twice and still get the shape (Priority: P3)

**Goal**: A shape with a side drawn twice is recognized, whatever the order of its strokes, and the extra stroke becomes part of the node.

**Independent Test**: Draw three sides of a rectangle, draw the fourth side twice, and pause: one rectangle node, all five strokes linked to it, no ink left on it.

- [X] T022 [US3] Keep only chains that are shapes in `src/core/recognition/outlines.ts` (R13): `chainOutlines` takes the test for "is a shape"; a closed chain that fails it is not kept and the search continues with the next join within the existing limits; only an accepted chain's strokes are marked used; the joined points of a chain are remembered against its strokes' point arrays and directions so that the same chain gives the same array in a later pass; with unit tests in `tests/unit/recognition/outlines.test.ts` (two overlapping strokes plus the three other sides, in every drawing order; the overlapping pair alone gives nothing and leaves both strokes free; outlines found by the existing tests are found unchanged and in the same order; the limits still hold; a repeated call returns the identical array) (FR-063)
- [X] T023 [P] [US3] Implement "runs along an outline" in a new `src/core/recognition/retrace.ts` (R13): whether every point of a stroke lies within the retrace tolerance of an outline's path, and its mean distance for choosing between two outlines; the tolerance as a named constant in `src/core/recognition/thresholds.ts`; with unit tests in a new `tests/unit/recognition/retrace.test.ts` (a stroke on a side; one that leaves the outline at one end; one that crosses the inside; the tolerance at its boundary) (FR-064, FR-065)
- [X] T024 [US3] Put both into `src/core/recognition/recognize.ts`: pass the shape test to the chain search; after connections and amendments are settled, absorb each open stroke that has no other role and runs along the outline of a shape accepted in this pass, the nearer outline when there are two; the node's strokes per data-model.md `Node.strokeIds`, its box per data-model.md `Node.bounds` from the chain alone; with unit tests in `tests/unit/recognition/recognize.test.ts` (acceptance scenarios 1 to 5 of User Story 3; a stroke that joins two nodes is a connection and is not absorbed; an arrowhead is not absorbed; shape and box are the same with and without the extra stroke; a stroke along a node converted in an earlier pass stays as ink; a whole outline drawn twice, as two closed strokes and as eight single sides, gives no node) (FR-063 to FR-066)
- [X] T025 [US3] Add overdrawn shapes to the corpus (R16, FR-073): in `tests/corpus/scenes.ts` add scenes with `group: 'overdrawn'` for a rectangle with one side twice, the two overlapping strokes drawn first, the overlap before a pause and the rest after it, a diamond with a side twice, and a shape with a line crossing its inside (the line stays as ink); run `npm run corpus:generate`; `npm run accuracy` passes with no recorded sketch lost
- [X] T026 [P] [US3] Add the PB-2 case "overdrawn pairs that never complete" (20 pairs of overlapping strokes among 500 eligible strokes, measured on passes after the first) to `tests/support/large-drawing.ts` and `tests/perf/conversion.gate.ts`; `npm run perf` passes (SC-014)

**Checkpoint**: User Story 3 works and every gate passes.

---

## Phase 6: User Story 4 - Draw a long shape at an angle (Priority: P4)

**Goal**: A shape clearly longer than wide is recognized at any angle and becomes an upright node; near-square shapes behave as before.

**Independent Test**: Draw a rectangle about twice as long as wide, turned by about 40 degrees, and pause: one upright rectangle node centered where it was drawn. A square on its corner is still a diamond.

- [X] T027 [US4] Lift the tilt limit for long shapes in `src/core/recognition/shape-fit.ts` (R14): when the variance along the long axis is at least the long-shape ratio (a named constant in `src/core/recognition/thresholds.ts`) times the variance across it, the tilt from the long axis is used whatever its size; otherwise the existing rule, unchanged; the fit reports the tilt it used and the bounding box of the outline straightened by it; with unit tests in `tests/unit/recognition/shape-fit.test.ts` (each shape, long, at 30, 45, 60 and 120 degrees; the ratio at its boundary; exactly 45 degrees straightens to horizontal; a square at 45 degrees is a diamond; every near-square case of the existing tests keeps its verdict; a long hexagon at an angle) (FR-067, FR-068)
- [X] T028 [US4] Attach lines to a turned shape in `src/core/recognition/connections.ts` (R14): a node box may carry a turn (pivot and angle), and a line end is turned back about the pivot before it is tested against the box; boxes without a turn behave exactly as before; with unit tests in `tests/unit/recognition/connections.test.ts` (an end on the slanted outline attaches; an end in an empty corner of the slanted shape's bounding box does not) (FR-070)
- [X] T029 [US4] Use both in `src/core/recognition/recognize.ts`: for a shape read at more than 15 degrees the node's box is the straightened box, per data-model.md `Node.bounds`, and within the pass it is known to connection recognition with its turn; for any smaller tilt the box is the bounding box of the outline's strokes as before; "drawn around another" is still judged by the bounding box of the strokes as drawn; with unit tests in `tests/unit/recognition/recognize.test.ts` (acceptance scenarios 1 to 6 of User Story 4; the node of a slightly tilted shape is unchanged from the first version; a long shape at 45 degrees inside a large frame; and, now that all four behaviors are in place, one pass that holds a late arrowhead, a hexagon, a retraced side and a tilted long shape gives an equal command when it is recognized twice, from fresh state and from remembered state) (FR-069, FR-070, FR-075)
- [X] T030 [US4] Add shapes at an angle to the corpus (R16, FR-073): in `tests/corpus/scenes.ts` add scenes with `group: 'rotation'`, every long shape at least twice as long as wide (spec Assumptions, "Clearly longer than wide"), for a long rectangle at 30, 45 and 60 degrees, a long ellipse, rounded rectangle, diamond and hexagon at an angle, a square on its corner (a diamond), and a slanted long rectangle with a line to another node; run `npm run corpus:generate`; tune the long-shape ratio if needed, with its boundary test; `npm run accuracy` passes with no recorded sketch lost

**Checkpoint**: All four stories work and every gate passes.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Whole-feature proof and documentation

- [X] T031 [P] Add the PB-2 case "hexagons and tilted long shapes among the shapes to convert" to `tests/support/large-drawing.ts` and `tests/perf/conversion.gate.ts`; `npm run perf` passes, first pass included (SC-014)
- [X] T032 [P] Update `README.md`: the "What it does" table and example mention the hexagon and the late arrowhead; the "Known limits" sentence drops the four closed limits and states what remains (flowcharts only; near-square shapes roughly upright; very wobbly polygons can still read as circles); and add to the limitation notes in `specs/001-sketch-to-mermaid/research.md` (R2, R3, R4) one line each pointing to the section of `specs/002-recognition-gaps/research.md` that closes it
- [X] T033 Run `npm run mutation`; for every surviving mutant in the code of this feature, add or strengthen a test, or mark it equivalent with a `// Stryker disable next-line` comment that gives the reason (001 R9); the score of `src/core` is at least 80
- [X] T034 Run every gate of quickstart.md in order (`npm run lint`, `npm run typecheck`, `npm test`, `npm run mutation`, `npm run accuracy`, `npm run perf`, `npm run build`, `npm run licenses`, `npm run e2e`) and fix what fails at its cause; then run `npm run accuracy:baseline` to record the new baseline in `tests/corpus/baseline.json` and confirm SC-009 (at least 95% overall, no recorded sketch lost) and SC-010 (at least 30 new sketches, at least 6 per group, at least 90% of them matching)
- [X] T035 Walk through manual scenarios 1 to 5 of quickstart.md in the built app (`npm run build`, `npm run preview`) and record the outcome of each in the pull request description

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies. T001 must be finished before any file under `src/` changes.
- **Foundational (Phase 2)**: after Setup. Blocks every story.
- **User Stories (Phases 3 to 6)**: each needs only Phase 2 for its behavior, with one exception: the hexagon cases of US4 (in T027 and T030) need US2. They share files (`recognize.ts`, `connections.ts`, `shape-fit.ts`, `thresholds.ts`, `scenes.ts`, `large-drawing.ts`, `recognition-gaps.spec.ts`), so they are done one after another in priority order, not side by side.
- **Polish (Phase 7)**: T031 needs US2 and US4; T032 to T035 need all four stories.

### Task Dependencies

- T005 needs T004 (the scene builder draws hexagons with the simulator).
- T006, T007, T008 in that order (types, then invariants, then commands); T009 needs T005 and T008; T010 needs T008; T011 needs nothing but the contracts.
- US1: T012, then T013; T014 in parallel with them; T015 and T016 need T013 and can run side by side; T017 needs T013 and T014.
- US2: T018, then T019, then T020; T021 needs T019.
- US3: T022 and T023 in parallel, then T024, then T025; T026 needs T024.
- US4: T027 and T028 in parallel, then T029, then T030.

### Within Each User Story

- Core recognition first, then the corpus scenes that judge it, then performance and end-to-end checks.
- A story is complete when its checkpoint holds: its acceptance scenarios pass and every gate passes, including "no recorded sketch lost".

### Parallel Opportunities

- Setup: T002 can run alongside T001. T003 follows T002 (same gate file).
- Foundational: T004 alongside T006 to T008; T010 and T011 alongside T009.
- Within stories: the tasks marked [P].

---

## Parallel Example: User Story 3

```text
Task T022: chain search keeps only shapes, in src/core/recognition/outlines.ts
Task T023: "runs along an outline", in src/core/recognition/retrace.ts
(then T024 joins them in recognize.ts)
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1: Setup (fixtures and the stricter accuracy gate, on unchanged code)
2. Phase 2: Foundational (model and file format version 2)
3. Phase 3: User Story 1
4. **Stop and validate**: late arrowheads work, undo and redo are exact, version 1 files open, every gate passes

### Incremental Delivery

1. Setup and Foundational: no visible change; files are saved as version 2
2. User Story 1: late arrowheads
3. User Story 2: hexagon, and polygons no longer become circles
4. User Story 3: overdrawn sides
5. User Story 4: long shapes at any angle
6. Polish: whole-feature gates, new baseline, documentation

The feature is merged as a whole: format version 2 is defined once, by contracts/saved-result-format.md, and covers both the hexagon and amendments from the first commit of Phase 2.

---

## Notes

- Commit after each task or logical group, on the feature branch, when the project owner asks for commits.
- A task is done when its tests pass and lint and type check are clean; a story is done when its checkpoint holds.
- Thresholds are tuned against the corpus (T020, T030). A change to a threshold changes its boundary test in the same task.
- The two `late-arrowhead` sketches are the only existing sketches whose expected diagram changes, and only because FR-050 changes what is correct; `RELABELLED` in `scripts/update-baseline.ts` is the record of that.
