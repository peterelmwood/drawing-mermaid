# Saved results written by version 1

These files prove that results saved by the first version of the app still open with exactly
the content they were saved with (specs/002-recognition-gaps, FR-071 and SC-013). The test is
`tests/unit/persistence/v1-fixtures.test.ts`.

They were written once, by the first version's own code (commit `6e7f9b4`, format version 1):
each sketch of `tests/corpus/sketches/` named below was drawn pass by pass with a conversion
after each pass, changed as the table says, and saved with that commit's `serialize`. The
documented example was read from `docs/file-format.md` as it was at that commit and saved the
same way.

Do not regenerate or edit them. A file written by a later version of the code is not evidence
of what the first version wrote.

| File                                 | What it covers                                                                                             |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `documented-example.dmd.json`        | the complete example of `docs/file-format.md`, version 1                                                   |
| `rectangle-1.dmd.json`               | one rectangle node                                                                                         |
| `rounded-1.dmd.json`                 | one rounded node                                                                                           |
| `diamond-1.dmd.json`                 | one diamond node                                                                                           |
| `circle-1.dmd.json`                  | one circle node                                                                                            |
| `ellipse-1.dmd.json`                 | a circle node from an ellipse                                                                              |
| `rectangle-four-strokes-1.dmd.json`  | a node made of four strokes                                                                                |
| `arrow-down-1.dmd.json`              | a directed connection                                                                                      |
| `plain-line-1.dmd.json`              | an undirected connection                                                                                   |
| `two-way-arrow-1.dmd.json`           | a bidirectional connection                                                                                 |
| `arrow-separate-head-1.dmd.json`     | a connection with its arrowhead as a second stroke                                                         |
| `two-way-separate-heads-1.dmd.json`  | a bidirectional connection of three strokes                                                                |
| `arrow-drawn-backwards-1.dmd.json`   | a connection whose path was reversed                                                                       |
| `curved-arrow-1.dmd.json`            | a connection with a curved path                                                                            |
| `nodes-then-arrow-1.dmd.json`        | two conversions (multi-pass drawing)                                                                       |
| `three-sides-then-fourth-1.dmd.json` | ink left by one pass and converted by the next                                                             |
| `line-then-its-node-1.dmd.json`      | a line that waits for its node                                                                             |
| `second-diagram-later-1.dmd.json`    | several conversions                                                                                        |
| `late-arrowhead-1.dmd.json`          | a converted link with an arrowhead the first version left on it as ink                                     |
| `box-around-boxes-1.dmd.json`        | nodes with a frame left as ink                                                                             |
| `node-and-scribble-1.dmd.json`       | a node beside ink                                                                                          |
| `triangle-1.dmd.json`                | ink only: no conversion at all                                                                             |
| `flowchart-1.dmd.json`               | labels on a node and on a connection, one of them changed twice                                            |
| `decision-1.dmd.json`                | the last conversion undone: held strokes, and a conversion in the redo stack                               |
| `chain-of-three-1.dmd.json`          | a conversion undone, then a new stroke: held strokes with an empty redo stack                              |
| `pipeline-1.dmd.json`                | a stroke drawn and undone: an addStroke in the redo stack                                                  |
| `hub-1.dmd.json`                     | a label, a stroke and a conversion undone in turn, then the conversion redone: two steps in the redo stack |
| `there-and-back-1.dmd.json`          | a conversion undone and redone: strokes that were held are converted again                                 |
