# Contract: Saved-Result File Format, Version 1

**Date**: 2026-12-05 | **Covers**: FR-037 to FR-041, constitution Principle II and Product Constraints

A saved result is a UTF-8 JSON file. The suggested file name is `drawing.dmd.json`. The app accepts any file name; it decides by content, not by extension. The published copy of this description lives in `docs/file-format.md`.

## Top level

```json
{
  "format": "drawing-mermaid",
  "version": 1,
  "mermaid": "flowchart TD\n    n1[\"Node 1\"]",
  "document": { },
  "history": { "undo": [], "redo": [] }
}
```

| Field | Type | Meaning |
| --- | --- | --- |
| `format` | string | always `"drawing-mermaid"` |
| `version` | integer | format version; this document describes `1` |
| `mermaid` | string \| null | the Mermaid text at the time of saving; `null` when nothing was converted. It is included so other tools can read the output without the app. On opening, the app regenerates the text from `document` |
| `document` | object | the drawing; see below |
| `history` | object | the undo and redo stacks; see below |

No other top-level fields are allowed in version 1.

## `document`

```json
{
  "strokes": [
    { "id": "s1", "held": false, "points": [ { "x": 10, "y": 12, "t": 0 }, { "x": 14, "y": 12.5, "t": 8 } ] }
  ],
  "nodes": [
    { "id": "n1", "shape": "rectangle", "bounds": { "x": 10, "y": 10, "width": 120, "height": 60 }, "label": null, "strokeIds": ["s1"] }
  ],
  "connections": [
    { "id": "e1", "from": "n1", "to": "n2", "direction": "directed", "label": "yes", "path": [ { "x": 70, "y": 70 }, { "x": 70, "y": 140 } ], "strokeIds": ["s3", "s4"] }
  ],
  "conversions": [
    { "id": "c1", "strokeIds": ["s1"], "nodeIds": ["n1"], "connectionIds": [] }
  ],
  "nextIds": { "stroke": 5, "node": 3, "connection": 2, "conversion": 3 }
}
```

Field types and rules are those of the entities in [../data-model.md](../data-model.md). `conversions` is the stroke-to-element mapping that Principle II requires: each entry says which strokes became which Mermaid elements, and the element ids are the identifiers used in the Mermaid text.

## `history`

`undo` and `redo` are arrays of commands, oldest first in `undo`, next-to-redo last in `redo`.

```json
{ "kind": "addStroke", "stroke": { "id": "s1", "held": false, "points": [ ] } }
{ "kind": "convert", "conversion": { }, "nodes": [ ], "connections": [ ] }
{ "kind": "setLabel", "elementId": "n1", "before": null, "after": "Start" }
```

## Opening a file: validation

The app refuses a file, explains why in plain language, and leaves the current drawing untouched, when any of these checks fails. Checks run in this order and stop at the first failure.

| # | Check | Message to the user (meaning) |
| --- | --- | --- |
| 0 | The file is at most 20 MB | This file is too large to be a drawing-mermaid result |
| 1 | The file parses as JSON | This file is not a drawing-mermaid result, or it is damaged |
| 2 | `format` is `"drawing-mermaid"` | This file is not a drawing-mermaid result |
| 3 | `version` is an integer the app supports. A higher version than the app knows | This file was made by a newer version of drawing-mermaid; update the app to open it |
| 4 | The structure matches this description exactly (types, required fields, no unknown fields) | This file is damaged |
| 5 | The document satisfies every invariant in the data model | This file is damaged |
| 6 | The history is consistent with the document: reverting every `undo` command in turn succeeds and ends at the empty document, and from the saved document, applying every `redo` command in turn succeeds | This file is damaged |

## Round trip

Saving a session and opening the resulting file yields a session with an equal document and equal history (FR-040). The reopened session is not marked as having unsaved changes.

## Versioning

- The version increases by 1 whenever a file written by the new app could be misread by an older app.
- An app MUST either open an older version correctly or refuse it with a clear message. It MUST NOT guess (constitution, Product Constraints).
- Version 1 is the first version, so there is nothing older to migrate.
