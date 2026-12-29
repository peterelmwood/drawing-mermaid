# Quickstart: Baseline Sketch-to-Mermaid Converter

**Date**: 2026-12-05 | **Plan**: [plan.md](plan.md)

How to run the app and prove the feature works. Details of formats and behavior are in the [data model](data-model.md) and the [contracts](contracts/).

## Prerequisites

- Node.js 24 or later and Bun 1.4 or later
- For end-to-end tests, Playwright's browsers: `bunx playwright install`

## Setup and run

```text
bun install
bun run dev        # serves the app locally; open the printed URL
bun run build      # produces the static site in dist/
bun run preview    # serves dist/ for a production-like check
```

## Quality gates

Run these before merging. CI runs the same commands.

| Command | Proves | Expected |
| --- | --- | --- |
| `bun run lint` | formatting and lint rules | no errors, no warnings |
| `bun run typecheck` | static types | no errors |
| `bun run test` | unit and property tests | all pass |
| `bun run mutation` | tests detect injected bugs in `src/core` | mutation score at least 80 |
| `bun run accuracy` | recognition on the labelled corpus | at least 90% exact matches, not below the baseline, every output valid |
| `bun run perf` | conversion pass budget (PB-2) | every median within its budget |
| `bun run e2e` | acceptance flows in Chromium, Firefox and WebKit, and in-browser budgets (PB-1, PB-3, PB-4) in Chromium | all pass |
| `bun run licenses` | every dependency shipped with the app has an MIT-compatible license | no violations |

`bun run check` runs the first four in order. `bun run e2e` builds the app itself. `bun run licenses` also inspects the built app, so run `bun run build` before it.

When recognition has improved and the corpus rate has gone up, `bun run accuracy:baseline` records the new rate as the baseline that later runs must not fall below. `bun run corpus:generate` regenerates the synthetic sketches from their fixed seeds.

## Manual validation scenarios

Use a fresh browser profile so that the default settings apply.

### 1. Draw and convert (User Story 1)

1. Open the app. The Mermaid area shows guidance, and Copy is disabled.
2. Draw a rectangle. Stop for about two seconds.
   - The strokes become a tidy rectangle in the same place.
   - The Mermaid text shows `flowchart TD` and one node, `n1["Node 1"]`.
   - The preview shows one box shortly afterwards.
3. Below it, draw a diamond; then draw a line from the rectangle to the diamond ending in an arrowhead. Pause.
   - The text gains `n2{"Node 2"}` and `n1 --> n2`.
4. Draw a scribble away from the shapes and pause. It stays as ink and the text does not change.
5. Press Copy and paste into a text editor: the pasted text equals the Mermaid text shown.

### 2. Undo and redo (User Story 2)

1. Press Ctrl+Z until the last conversion is undone: its strokes reappear exactly as drawn, and its elements leave the canvas and the text.
2. Press Ctrl+Y: the elements return with the same identifiers.
3. Undo the conversion again, draw a new shape elsewhere, and pause: the new shape converts, and the strokes from the undone conversion stay as ink.
4. Redo is now disabled.

### 3. Labels (User Story 3)

1. Double-click a node, type `Is it "valid"?`, press Enter.
   - The node shows the text, the Mermaid text contains `"Is it #34;valid#34;?"`, and the preview shows the label as typed.
2. Double-click the connection, type `yes`, press Enter: the text shows `-->|"yes"|`.
3. Double-click the node, clear the text, press Enter: the placeholder name returns.
4. Press Ctrl+Z: the previous label returns.

### 4. Save and reopen (User Story 4)

1. With a diagram on screen, press Ctrl+S. A file named `drawing.dmd.json` is downloaded and the unsaved-changes indicator disappears.
2. Draw one more stroke, then choose New: the app asks for confirmation. Confirm.
3. Press Ctrl+O and choose the saved file: the canvas, labels and Mermaid text match what was saved.
4. Press Ctrl+Z repeatedly: undo walks back through the saved history, including turning conversions back into strokes.
5. Open a text file that is not a saved result: the app explains that it cannot be opened, and the current drawing is unchanged.

### 5. Pause duration (User Story 5)

1. Set the pause duration to 0.5 and draw a shape: it converts about half a second after the pointer is lifted.
2. Reload the page: the control still shows 0.5.
3. Enter 30: the app explains the allowed range and the control returns to 0.5.

## Where things live

| To change | Look in |
| --- | --- |
| Recognition rules and thresholds | `src/core/recognition/` |
| Mermaid text | `src/core/mermaid/` and [contracts/mermaid-output.md](contracts/mermaid-output.md) |
| File format | `src/core/persistence/` and [contracts/saved-result-format.md](contracts/saved-result-format.md) |
| Labelled sketches | `tests/corpus/` |
| What the interface offers and its test hooks | `src/ui/`, `index.html` and [contracts/ui-contract.md](contracts/ui-contract.md) |
