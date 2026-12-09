# Research: Baseline Sketch-to-Mermaid Converter

**Date**: 2026-12-05 | **Plan**: [plan.md](plan.md)

Each section records a decision, why it was made, and what else was considered. Package versions were checked against the npm registry on 2026-12-05; Mermaid's escaping and parsing behavior were checked against its current documentation.

## R1. Language, build and UI approach

**Decision**: TypeScript 6.0 in strict mode, built with Vite 8, with no UI framework. The interface is built with the DOM directly and a Canvas 2D drawing surface.

**Rationale**: the project owner chose a browser app. TypeScript gives the static analysis Principle VII asks for. The UI is one canvas, one output panel and a toolbar, which does not justify a framework (Principle VII: no dependency until a requirement needs it). TypeScript is pinned below 6.1 because typescript-eslint 8.74 declares `typescript >=4.8.4 <6.1.0`; TypeScript 7 is current but the lint tooling does not support it yet.

**Alternatives considered**: React or Preact (adds a dependency and a rendering model for very little UI); TypeScript 7 (unsupported by typescript-eslint, which would cost the type-checked lint rules); SVG instead of Canvas for ink (simpler hit testing, but per-point DOM updates are slower than incremental canvas drawing at 500 strokes).

## R2. Shape recognition: superellipse exponent fit

**Decision**: classify a closed outline by fitting a single number, the exponent `p` of a superellipse `|u|^p + |v|^p = 1`, to the outline's points after normalizing them to the outline's bounding box (`u`, `v` in `[-1, 1]`).

| Fitted exponent `p` | Shape | Intuition |
| --- | --- | --- |
| `p ≤ 1.3` | diamond | `p = 1` is an exact diamond |
| `1.6 ≤ p ≤ 2.6` | circle (ellipses included) | `p = 2` is an exact ellipse |
| `3 ≤ p ≤ 9` | rounded rectangle | corner radius of roughly a quarter to two thirds of the half-side |
| `p ≥ 12` | rectangle | `p → ∞` is an exact rectangle |
| anything between the bands | not converted | ambiguous, so not guessed (Principle I) |

The fit takes 64 points resampled evenly along the outline and, for each exponent in a fixed, ordered list of candidates, measures how unevenly the points follow a curve of that exponent: the mean difference between each point's radius `(|u|^p + |v|^p)^(1/p)` and the average radius, as a share of that average. The candidate with the lowest deviation wins. The size of the curve is left free because a hand wobbles to both sides of the line it means, while the bounding box only sees the outermost wobble. For the boxy exponents the straight middle of the longer side is taken out before measuring, so that a long rounded rectangle is not mistaken for a rectangle. An outline is accepted only if:

- it is closed: the gap between its start and end is at most 20% of its bounding-box diagonal;
- it is large enough: both sides of its bounding box are at least 24 px;
- it goes around its middle once (between 0.85 and 1.25 turns), which a scribble or a double loop does not;
- the best deviation is at most 0.08 (a scribble fits no exponent well).

A shape tilted by up to 15 degrees is straightened before the fit: the tilt is estimated from the long axis of a long shape, or from the directions of the edges of a compact one, and the fit is tried at that tilt and at four small offsets from it.

All band edges and thresholds are named constants in one module (`src/core/recognition/thresholds.ts`) and are tuned against the corpus.

**Rationale**: one continuous parameter separates all four shapes, so the classifier is a few lines of arithmetic that is deterministic, fast, easy to unit-test at exact values (`p = 1`, `2`, `∞`), and easy to explain. The gaps between bands give a principled "not sure, so do not convert" outcome.

**Alternatives considered**: corner detection and counting (sensitive to how sloppily corners are drawn, and needs separate logic for round shapes); template matchers such as the $1 recognizer (need per-shape templates, are rotation-normalizing in ways that confuse squares and diamonds); a trained classifier (not deterministic to reason about, needs training data, ruled out by the project owner's choice of geometry rules).

**Limitations, recorded as assumptions**:

- Shapes are expected to be roughly axis-aligned (within 15 degrees). A square rotated by 45 degrees is, by definition here, a diamond. Feature 002 lifted this for shapes clearly longer than wide: see [R14 of the research for feature 002](../002-recognition-gaps/research.md).
- Only the four shapes exist. A closed outline of another kind is not refused for being unknown: a hexagon or an octagon lies close to an ellipse and is read as a circle. Feature 002 closed this: a hexagon is a node shape and other polygons are refused, see [R12 of the research for feature 002](../002-recognition-gaps/research.md).

## R3. Assembling outlines from several strokes

**Decision**: a single closed stroke is an outline candidate on its own. Open strokes are chained into a candidate when their endpoints meet: starting from the earliest unused open stroke, follow the nearest unused endpoint within a join tolerance (the larger of 12 px and 15% of the longer stroke's length) until the chain returns to its start. A chain that closes becomes one outline made of those strokes, in drawing order. A chain that does not close is released and its strokes stay available for connection recognition. An outline is made of at most 8 strokes.

Strokes are processed in the order they were drawn, and ties are broken by stroke id, so the result is deterministic (FR-009).

**Rationale**: this covers the common ways people draw boxes (one loop, two "L" halves, four sides) with one simple rule, and satisfies FR-011. Because every conversion reconsiders all eligible strokes (FR-008), a shape finished after an early pause is still found.

**Alternatives considered**: clustering by bounding-box overlap (merges unrelated nearby strokes); requiring single-stroke shapes (fails FR-011).

**Closed by feature 002**: see [R13 of the research for feature 002](../002-recognition-gaps/research.md), which keeps only chains that are shapes and takes the extra stroke into the node.

**Known limitation** (of the first version): a chain that closes is tried as a shape only once. Two strokes drawn over each other (a side gone over twice) can close on each other, fail the fit, and then no longer be tried together with the strokes that would have completed the shape. Those strokes stay in the sketch; nothing wrong is converted.

## R4. Connections and arrowheads

**Decision**:

- **Shaft**: an open stroke not used by an outline is a connection shaft when its two ends attach to two different nodes. An end attaches to the nearest node whose bounding box, grown by a margin (the larger of 12 px and 15% of that node's smaller side), contains the end point. Nodes may be existing ones or ones recognized in the same pass (FR-013).
- **Arrowhead in the same stroke**: the stroke is first reduced to its corners (4 px tolerance). If it makes a sharp turn (more than 100 degrees) and everything after the turn stays close to it (within 40 px, and within half the line's length), the turn is the tip: the part before it is the shaft and the rest is the head at that end. The same test is applied from the start of the stroke for a head there.
- **Arrowhead as separate strokes**: an open stroke that is short (at most half the shaft's length and at most 60 px long), whose middle lies within 30 px of a shaft end and which passes within 12 px of that end is an arrowhead for that end and becomes part of the connection's strokes.
- **Direction**: a head at one end gives a directed connection toward that end; heads at both ends give a bidirectional connection; no head gives an undirected connection (FR-012).
- **Not converted**: a line with a loose end, a line from a node to itself, and any closed outline drawn around another node or candidate (FR-015). One shape is around another when its box contains the other's center and is not the smaller of the two; the area test keeps a small shape in the middle of a large frame from counting as "around" the frame. Two shapes drawn over each other are each around the other, and neither converts.

**Rationale**: attachment by proximity to a node's box tolerates lines that stop short of or overshoot the shape's edge. The shaft does not have to be straight, so curved connectors work.

**Alternatives considered**: requiring straight lines (rejects natural curved arrows); snapping loose ends to the nearest node at any distance (invents connections the user did not draw, against Principle I).

**Closed by feature 002**: see [R11 of the research for feature 002](../002-recognition-gaps/research.md), which lets a late arrowhead join the existing connection.

**Known limitation of the first version, recorded in the spec's edge cases**: an arrowhead drawn after its line was already converted does not change that connection; the head stays in the sketch.

## R5. Document model and undo history

**Decision**: the document is an immutable value. Every change is a command with a pure `apply` and a pure `revert`: `addStroke`, `convert`, `setLabel`. History is two stacks of commands (undo and redo). Reverting a `convert` removes its elements and marks its strokes as held, so they are not converted again (FR-034); applying it again clears the hold and restores the identical elements without running recognition (FR-032). Identifier counters are part of the document, so undo and redo reproduce identifiers exactly (FR-022).

**Rationale**: commands are small, so the whole history can be written to the saved file at a cost proportional to the drawing (FR-038), which keeps conversions undoable after reopening (Principle III). Pure functions over immutable values are straightforward to unit-test, property-test and mutation-test.

**Alternatives considered**: a stack of whole-document snapshots (trivially exact, but saving it duplicates every stroke once per step); not saving history and offering a separate "revert to sketch" action after reopening (a second mechanism for the same outcome, and it would lose redo and label history).

## R6. Mermaid text generation and label escaping

**Decision**: the generator is a pure function from document to text, specified exactly in [contracts/mermaid-output.md](contracts/mermaid-output.md). Labels are always emitted inside double quotes. Within a label, letters, digits, spaces and a short allow-list of punctuation (`. , ? ! ' - _ / + = ( ) %`) are written as they are; every other character is written as a Mermaid entity code, `#<decimal code point>;` (for example `"` becomes `#34;` and `#` becomes `#35;`).

Flow direction is `LR` when the summed horizontal distance between connected nodes' centers exceeds the summed vertical distance, and `TD` otherwise (FR-021).

**Rationale**: Mermaid documents entity codes as the way to put reserved characters in quoted text, and notes that backslash escapes are not processed. An allow-list is safer than a deny-list: a character nobody thought of is encoded, not passed through. Encoding the backtick prevents a label from being read as a Markdown string, and encoding `<`, `>` and `&` keeps labels from being read as HTML.

**Verification**: a test passes every printable ASCII character, a sample of non-ASCII text, and fast-check-generated strings through the generator and requires Mermaid's own `parse` to accept the result (FR-020, FR-027).

**Alternatives considered**: a deny-list of known-bad characters (fails open); encoding every non-alphanumeric character (valid, but makes the copied text hard to read for ordinary labels).

## R7. Saved-result format and validation

**Decision**: a JSON file with the extension `.dmd.json`, specified in [contracts/saved-result-format.md](contracts/saved-result-format.md). It carries a format tag, an integer version, the Mermaid text, the document, and the undo and redo stacks. Loading validates in four steps: it parses as JSON; the tag and version are supported; the structure matches a zod schema; and the content is internally consistent (references resolve, invariants hold, and reverting the whole undo stack reaches an empty document). Any failure refuses the file with a specific plain-language message and leaves the current drawing untouched (FR-041).

Saving uses a browser download; opening uses a file picker. Both work in every target browser.

**Rationale**: JSON is inspectable and versionable, and a saved result can be dropped into the accuracy corpus as-is because it already contains strokes and their expected elements. zod replaces a large amount of hand-written structural checking with a declarative schema; it is MIT-licensed and needed by FR-041.

**Alternatives considered**: a binary format (smaller, but opaque and harder to document); hand-written validators (more code to write, test and mutate for no benefit); the File System Access API for in-place saving (Chromium-only; can be added later without changing the format).

## R8. Performance budgets and how they are measured

**Decision**: the budgets are PB-1 to PB-4 in the plan.

- **Rendering design**: two stacked canvases. The lower one holds finished strokes and converted elements and is redrawn only when the document changes. The upper one holds the stroke in progress, and each pointer event draws only the new segment. Per-event cost is therefore independent of drawing size (PB-1).
- **Conversion on the main thread**: recognition, applying the command and generating the Mermaid text run synchronously when the pause elapses, never while a stroke is in progress, and must fit in one frame (PB-2). A worker was rejected: it adds asynchronous races between a conversion in flight and a new stroke, and measurement does not show a need for it.
- **PB-1 measurement**: a Playwright spec loads a 500-stroke, 100-element fixture, then times synchronous dispatch of pointer-move events inside the page and asserts on the median and 95th percentile.
- **Remembered analysis**: every pass reconsiders all eligible strokes (FR-008), and most of them were examined by the pass before. Strokes are immutable, so what a pass works out for one (the fit of its outline, its shaft and arrowheads, the reach of each node) is remembered against the stroke's own points in a `WeakMap` and reused. A pass therefore pays only for strokes it has not seen; the result is the same as without the memory, and the memory is freed with the stroke.
- **PB-2 measurement**: `npm run perf` runs the conversion pass on generated 500-stroke fixtures in Node and asserts on the median of 30 runs for three cases (strokes to convert, nothing to convert, a few new strokes among 496 examined ones). The first pass over 500 strokes never examined before, as happens after opening a file, is measured against 100 ms. It is a plain script run with `tsx`, not a Vitest file: Vitest reaches imported functions through module objects, which made this code about three times slower than in the built app. Using a median over many runs keeps the gate stable.
- **PB-3 measurement**: a Playwright spec with the pause set to its minimum draws on a 500-stroke, 100-element drawing five times and measures from the scheduled conversion time to the Mermaid text changing. The median must be within 100 ms and no conversion may take more than 300 ms (SC-006).
- **PB-4 measurement**: a Playwright spec times a preview render of a 25-element diagram and reports the time at 100 elements.

**Preview scheduling**: the preview render is requested 400 ms after the sketch has settled, meaning no stroke is in progress and no conversion is waiting for the pause, and is cancelled if a stroke begins first; it is requested again after the next change. This keeps the one main-thread cost that is outside our control away from active drawing and from the conversion that follows it (plan, Complexity Tracking). Without the second condition, measurements showed a render started after one conversion delaying the next by 70 to 150 ms.

**Preview loading**: Mermaid's library is large, so it is split into its own chunks and fetched in the background as soon as the page is idle, not on first use. First ink is not delayed by it, and the app keeps working if the network drops after the page has loaded (FR-049). A fetch that fails is tried again by the next preview.

**Preview layout**: Mermaid 12 lays flowcharts out with ELK unless told otherwise. ELK is not shipped (R9), so the app sets Mermaid's `layout` option to `dagre`.

## R9. Test strategy and tooling

**Decision**:

- **Unit tests** (Vitest) for every core module, with exact-value cases (ideal shapes at known exponents, boundary values of every threshold).
- **Property tests** (fast-check) for the laws that must hold for all inputs: redo after undo restores the same document; reverting the whole history reaches the empty document; no stroke is ever lost; save then load yields an equal session; generated text is always accepted by Mermaid's parser.
- **Mutation testing** (StrykerJS 10, Vitest runner, TypeScript checker) over `src/core/**`, break threshold 80, incremental mode to keep runs short.
- **Accuracy corpus**: labelled sketches stored as saved results with their expected Mermaid text. The first set is generated by a seeded script that imitates hand drawing (jitter, overshoot, gaps, uneven speed, multi-stroke variants). Sketches saved from the running app can be added to the corpus directly. The runner reports the exact-match rate and compares it with a committed baseline.
- **UI unit tests** (Vitest with jsdom) for every `src/ui` module, shipped in the same change as the module (Principle VI). The canvas renderer draws through a small drawing-context interface, so tests pass a recording stub. Rules that can live without the DOM are kept in `src/core` (for example stroke capture, with its minimum-movement and single-pointer rules), so that mutation testing covers them.
- **Generated sessions**: `tests/support/arbitraries.ts` builds valid sessions for fast-check by performing random sequences of commands, so property tests only ever see reachable states.
- **End-to-end tests** (Playwright) for the acceptance scenarios that involve the real UI, and for the in-browser timing budgets. Timing specs run in Chromium only.
- **Determinism**: the scheduler takes its timer functions as parameters, generators are seeded, and no test depends on wall-clock time except the budget runners, which use medians.

**Equivalent mutants**: a surviving mutant that cannot change behavior is silenced with a `// Stryker disable next-line <mutator>: <reason>` comment at the code it applies to, so the reason is recorded where it is reviewed.

**Licenses**: `scripts/check-licenses.ts` lists the licenses of all production dependencies, including transitive ones, and fails on any that is not on an MIT-compatible allow-list (constitution, Product Constraints). One package is installed but not shipped: `elkjs`, which Mermaid depends on for an optional layout and which is licensed under EPL-2.0 or GPL-3.0-or-later. The build replaces it with a stub (`src/stubs/elkjs.ts`, aliased in `vite.config.ts`), which also removes 1.5 MB from the app. The license check lists such packages with their reason and searches the built app for each one's marker text, so the exception cannot hide a package that is in fact shipped.

**Accuracy baseline**: `npm run accuracy:baseline` records the current exact-match rate in `tests/corpus/baseline.json`. It is run deliberately, when recognition has improved; the gate fails when the rate falls below it.

**Rationale**: this maps directly onto Principle VI and the five merge gates. Mermaid's parser needs a DOM, so the validity tests run under jsdom; if jsdom proves insufficient for a parser feature, the same checks run in the Playwright suite.

**Caveat**: a synthetic corpus measures the rules against the generator's idea of hand drawing, not against real hands. It is the baseline that makes regressions visible, and it should be extended with real sketches as they are collected.

## R10. Preferences, clipboard and leaving the page

**Decision**: the pause duration is stored in `localStorage` under one key and validated on read (an invalid stored value falls back to the default). Copy uses the asynchronous Clipboard API and reports failure with a message telling the user to select and copy the text manually. Unsaved changes are tracked with a dirty flag that is set by any change and cleared by save, open and new; `beforeunload` and confirmation prompts use it (FR-042).

**Rationale**: these are the standard, dependency-free browser mechanisms. The dirty flag is deliberately conservative: undoing back to the saved state still counts as unsaved, which can only cause an unnecessary prompt, never lost work.

**Alternatives considered**: comparing the document with the last saved copy to compute dirtiness (more precise, more code, no safety benefit).
