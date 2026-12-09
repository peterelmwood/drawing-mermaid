# Contract: Saved-Result File Format, Version 2

**Date**: 2026-12-08 | **Covers**: FR-071, FR-072, constitution Principle II and Product Constraints

Version 2 is [version 1](../../001-sketch-to-mermaid/contracts/saved-result-format.md) with the three changes below. Everything else (the top level, strokes, connections' fields, `nextIds`, `addStroke` and `setLabel`, the order of validation checks and their messages, the size limit, the round-trip guarantee) is as in version 1. The published description, `docs/file-format.md`, is rewritten to describe version 2 in full, with a section on reading version 1.

## Changes from version 1

### 1. `version` is `2`

```json
{
  "format": "drawing-mermaid",
  "version": 2,
  "mermaid": "flowchart TD\n    n1{{\"Node 1\"}}",
  "document": { },
  "history": { "undo": [], "redo": [] }
}
```

### 2. A node's `shape` may be `hexagon`

| Field | Type | Meaning |
| --- | --- | --- |
| `shape` | string | one of `rectangle`, `rounded`, `diamond`, `circle`, `hexagon` |
| `bounds` | object | the place and size of the tidy node. It is the bounding box of the strokes that form the node's outline, or, for a shape that was drawn at an angle of more than 15 degrees, of that outline straightened. It need not contain every stroke of the node |

### 3. Conversions and `convert` commands record amended connections

A conversion, wherever it appears (in `document.conversions` and inside a `convert` command):

| Field | Type | Meaning |
| --- | --- | --- |
| `id`, `nodeIds`, `connectionIds` | | as in version 1 |
| `strokeIds` | array of strings | every stroke converted in this step: the strokes of the elements it created, as they were created, and the strokes it added to connections it amended; each listed once |
| `amendedConnectionIds` | array of strings | **new, required**. The connections created by an earlier conversion to which this step added arrowhead strokes. Empty when there are none |

A conversion creates or amends at least one element.

A `convert` command:

```json
{
  "kind": "convert",
  "conversion": { "id": "c3", "strokeIds": ["s5"], "nodeIds": [], "connectionIds": [], "amendedConnectionIds": ["e1"] },
  "nodes": [],
  "connections": [],
  "amendments": [
    {
      "before": { "id": "e1", "from": "n1", "to": "n2", "direction": "undirected", "label": null, "path": [{ "x": 70, "y": 70 }, { "x": 70, "y": 140 }], "strokeIds": ["s3"] },
      "after": { "id": "e1", "from": "n1", "to": "n2", "direction": "directed", "label": null, "path": [{ "x": 70, "y": 70 }, { "x": 70, "y": 140 }], "strokeIds": ["s3", "s5"] }
    }
  ]
}
```

| Field | Type | Meaning |
| --- | --- | --- |
| `conversion`, `nodes`, `connections` | | as in version 1 |
| `amendments` | array of objects | **new, required**. One entry for each id in `conversion.amendedConnectionIds`, in the same order. `before` and `after` are connections with the fields of a connection in `document` |

Applying the command also replaces each amended connection by its `after`; reverting it also replaces each by its `before`. The rules that `before` and `after` must satisfy are in the [data model](../data-model.md#connectionamendment-new).

### Invariants

Invariant 4 of version 1 is replaced by invariants 4a to 4d of the [data model](../data-model.md#document-changed-invariants).

## Opening a file: versions

| `version` | The app |
| --- | --- |
| `1` | checks the file against the version 1 structure exactly as the first version did (so `hexagon`, `amendedConnectionIds` and `amendments` are refused in a version 1 file), then adds an empty `amendedConnectionIds` to every conversion and an empty `amendments` to every `convert` command, then applies checks 5 and 6 |
| `2` | checks the file against the version 2 structure, then applies checks 5 and 6 |
| an integer greater than `2` | refuses: "This file was made by a newer version of drawing-mermaid. Update the app to open it." |
| anything else | refuses: "This file is damaged and cannot be opened. Your current drawing has not been changed." |

A version 1 file opens with the same strokes, elements, labels, counters and undo and redo steps it was saved with (FR-071). Saving it again writes a version 2 file.

The first version of the app refuses a version 2 file with its message for a newer version. That is the intended behavior (FR-072).

## Versioning

- The version increased from 1 to 2 because a version 1 app would misread a hexagon node and an amended connection as damage.
- Version 1 files are opened; they are not rewritten until the user saves.
