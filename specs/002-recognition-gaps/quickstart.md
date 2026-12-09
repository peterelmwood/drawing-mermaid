# Quickstart: Close the Recognition Gaps

**Date**: 2026-12-08 | **Plan**: [plan.md](plan.md)

How to prove this feature works. Setup, prerequisites and the full list of commands are in the [quickstart of 001](../001-sketch-to-mermaid/quickstart.md); nothing about running the app changes.

## Quality gates

Run every gate of 001 before merging. What this feature changes in their expected results:

| Command | Expected with this feature |
| --- | --- |
| `npm run lint`, `npm run typecheck` | no errors, no warnings |
| `npm test` | all pass, including: version 1 fixtures in `tests/fixtures/v1/` open with identical content (SC-013); history and persistence laws over sessions with amendments and hexagons (SC-012) |
| `npm run mutation` | mutation score of `src/core` at least 80 |
| `npm run accuracy` | at least 138 sketches (108 existing, at least 30 new, SC-010); at least 95% exact matches overall and at least 90% of the new ones (SC-009, SC-010); every sketch that matched before this feature still matches (FR-074); no node from a pentagon, heptagon, octagon, triangle or star (SC-011); every output valid Mermaid |
| `npm run perf` | every PB-2 median within 16 ms, including the cases for late arrowheads, overdrawn pairs, and hexagons and tilted shapes; first pass within 100 ms |
| `npm run e2e` | all pass, including `recognition-gaps.spec.ts`; PB-1, PB-3 and PB-4 unchanged |
| `npm run licenses` | no violations (no dependency was added) |

Once all of these pass, `npm run accuracy:baseline` records the new baseline. It refuses to record one that loses a sketch, apart from the two `late-arrowhead` sketches whose expected diagram this feature changes on purpose.

## Manual validation scenarios

Use a fresh browser profile so that the default pause of 1.5 seconds applies.

### 1. Late arrowhead (User Story 1)

1. Draw two rectangles, one above the other, and pause. Draw a plain line from the upper to the lower and pause.
   - The text shows `n1 --- n2`.
2. Draw a small V at the lower end of the line and pause.
   - The text shows `n1 --> n2`, the V's ink is gone, the tidy line has an arrowhead, and the status says "Updated 1 connection."
3. Draw a small V at the upper end and pause: the text shows `n1 <--> n2`.
4. Press Ctrl+Z once: the text shows `n1 --> n2` and the upper V is ink again. Draw anything elsewhere and pause: the V stays ink.
5. Press Ctrl+Z until the first V is ink again, then Ctrl+Y: the text shows `n1 --> n2` again.
6. Double-click the link, type `yes`, press Enter; draw a V at the upper end and pause: the text shows `n1 <-->|"yes"| n2`.

### 2. Hexagon and other polygons (User Story 2)

1. Draw a hexagon with points to the left and right and pause: a tidy hexagon appears, and the text shows `n1{{"Node 1"}}`. The preview shows a hexagon.
2. Draw a hexagon with a point at the top and pause: it becomes a hexagon node too.
3. Draw a pentagon and an octagon and pause: both stay as ink and the text does not change.
4. Draw a circle and an ellipse and pause: both become circle nodes, as before.
5. Draw an arrow from the first hexagon to the circle, label the hexagon, undo and redo: all as for other nodes.

### 3. A side drawn twice (User Story 3)

1. Draw a rectangle with one stroke per side, drawing the last side twice, and pause: one rectangle node, no ink left on it.
2. Press Ctrl+Z: five strokes are back as ink.
3. On a new drawing, draw one line twice over itself and pause (nothing converts). Then draw the other three sides of a rectangle that uses that line as its fourth side, and pause: one rectangle node, no ink left.
4. Draw a rectangle and, before pausing, a line straight through its middle from outside to outside: the rectangle converts and the line stays as ink.

### 4. Long shapes at an angle (User Story 4)

1. Draw a rectangle about twice as long as wide, turned by about 45 degrees, and pause: a rectangle node appears, upright, centered where it was drawn. The text shows a rectangle node.
2. Do the same with a long ellipse, a long rounded rectangle and a long diamond: each becomes its own shape.
3. Draw a square on its corner and pause: it becomes a diamond, as before.
4. Draw a long slanted rectangle and, before pausing, a line from its outline to an existing node: the line becomes a connection.

### 5. Files (FR-071, FR-072)

1. Open a file saved by the first version (any file in `tests/fixtures/v1/`, or one you saved earlier): the canvas, labels and text match, and undo walks back through its history.
2. Save it and open the saved file in a text editor: `"version": 2`.
3. With a diagram that has a hexagon and a late arrowhead, save, start a new drawing, and reopen: everything is back, and undo still restores the earlier direction and the arrowhead's ink.

## Where things live

| To change | Look in |
| --- | --- |
| Hexagon and polygon rules | `src/core/recognition/polygon.ts`, `shape-fit.ts`, `thresholds.ts`; [research R12](research.md#r12-the-polygon-reading-hexagons-accepted-other-polygons-refused) |
| Tilt of long shapes | `src/core/recognition/shape-fit.ts`; [research R14](research.md#r14-long-shapes-at-any-angle) |
| Chains and absorbed strokes | `src/core/recognition/outlines.ts`, `retrace.ts`; [research R13](research.md#r13-chains-are-kept-only-when-they-are-shapes-retraced-strokes-are-absorbed) |
| Late arrowheads | `src/core/recognition/connections.ts`, `recognize.ts`, `src/core/model/commands.ts`; [research R11](research.md#r11-a-late-arrowhead-amends-the-connection-inside-the-conversion) |
| File format | `src/core/persistence/`, `docs/file-format.md`, [contracts/saved-result-format.md](contracts/saved-result-format.md) |
| New labelled sketches | `tests/corpus/scenes.ts`, then `npm run corpus:generate` |
