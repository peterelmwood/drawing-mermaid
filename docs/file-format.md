# Saved-result file format, version 2

This document describes the file that drawing-mermaid writes when you save a drawing, and reads when you open one. It is meant for authors of other tools that want to read these files or produce them.

A saved result is a UTF-8 JSON file. The app suggests the file name `drawing.dmd.json`, but it accepts any name: it decides whether a file is a saved result by its content, not by its extension.

This document describes version 2, the version the app writes. The app also opens files of version 1; [Reading version 1](#reading-version-1) says how the two differ.

The app writes compact JSON (no indentation) with the fields in the order shown here. When reading, the order of fields and the whitespace between them do not matter.

## Top level

```json
{
  "format": "drawing-mermaid",
  "version": 2,
  "mermaid": "flowchart TD\n    n1[\"Node 1\"]",
  "document": {},
  "history": { "undo": [], "redo": [] }
}
```

| Field      | Type           | Meaning                                                                                |
| ---------- | -------------- | -------------------------------------------------------------------------------------- |
| `format`   | string         | Always `"drawing-mermaid"`.                                                            |
| `version`  | integer        | The format version. This document describes version `2`.                               |
| `mermaid`  | string or null | The Mermaid text at the time of saving, or `null` when the drawing has no nodes.       |
| `document` | object         | The drawing: the strokes, the flowchart elements made from them, and how they relate.  |
| `history`  | object         | The undo and redo stacks, so that a reopened drawing can still be undone step by step. |

All five fields are required, and no other top-level field is allowed. The same holds at every level of the file: every field described here is required, and a file with a field that is not described here is refused.

### The `mermaid` field

`mermaid` is there so that other tools can take the flowchart out of a file without understanding the rest. If you only want the diagram, read this one field.

The app does not trust it when opening a file. It regenerates the Mermaid text from `document`, so a tool that edits `document` does not have to keep `mermaid` in step for the app's sake, although it should for the sake of other readers.

The text is a Mermaid `flowchart`. Its first line is `flowchart TD` or `flowchart LR`; then comes one line per node, in the order of `nodes`, and one line per connection, in the order of `connections`, each indented by four spaces. The identifiers in the text are the `id` values of the nodes. The direction is `LR` when the connected nodes are, in total, further apart horizontally than vertically, and `TD` otherwise.

| Element                     | Written as             |
| --------------------------- | ---------------------- |
| node, shape `rectangle`     | `n1["label"]`          |
| node, shape `rounded`       | `n1("label")`          |
| node, shape `diamond`       | `n1{"label"}`          |
| node, shape `circle`        | `n1(("label"))`        |
| node, shape `hexagon`       | `n1{{"label"}}`        |
| connection, `directed`      | `n1 --> n2`            |
| connection, `bidirectional` | `n1 <--> n2`           |
| connection, `undirected`    | `n1 --- n2`            |
| connection with a label     | `n1 -->\|"label"\| n2` |

A node whose `label` is `null` is written with the placeholder name `Node <N>`, where `<N>` is the number in its id (`Node 3` for `n3`). In label text, letters, digits, spaces and the characters `. , ? ! ' - _ / + = ( ) %` are written as they are; every other character is written as a Mermaid entity code, `#<decimal code point>;`.

## Conventions

- **Coordinates** are CSS pixels in the space of the drawing canvas. The origin is the top-left corner, `x` grows to the right and `y` grows downward.
- **Numbers** are finite JSON numbers. Coordinates and times may have fractions; the version and the counters are integers.
- **Identifiers** are a one-letter prefix followed by a positive integer without leading zeros: `s<N>` for strokes, `n<N>` for nodes, `e<N>` for connections and `c<N>` for conversions. Within each array of the document, ids appear in increasing order of their numbers.
- **Labels** are either `null` or a string of 1 to 100 characters (counted in UTF-16 code units) on a single line, with no whitespace at the start or the end. Single line means no control characters (line breaks and tabs included) and no Unicode line or paragraph separators.

## `document`

<!-- prettier-ignore -->
```json
{
  "strokes": [
    { "id": "s1", "held": false, "points": [{ "x": 10, "y": 12, "t": 0 }, { "x": 14, "y": 12.5, "t": 8 }] }
  ],
  "nodes": [
    { "id": "n1", "shape": "rectangle", "bounds": { "x": 10, "y": 10, "width": 120, "height": 60 }, "label": null, "strokeIds": ["s1"] }
  ],
  "connections": [
    { "id": "e1", "from": "n1", "to": "n2", "direction": "directed", "label": "yes", "path": [{ "x": 70, "y": 70 }, { "x": 70, "y": 140 }], "strokeIds": ["s3", "s4"] }
  ],
  "conversions": [
    { "id": "c1", "strokeIds": ["s1"], "nodeIds": ["n1"], "connectionIds": [], "amendedConnectionIds": [] }
  ],
  "nextIds": { "stroke": 5, "node": 3, "connection": 2, "conversion": 3 }
}
```

| Field         | Type                 | Rules                                                          |
| ------------- | -------------------- | -------------------------------------------------------------- |
| `strokes`     | array of strokes     | In the order they were drawn, which is the order of their ids. |
| `nodes`       | array of nodes       | In the order of their ids.                                     |
| `connections` | array of connections | In the order of their ids.                                     |
| `conversions` | array of conversions | In the order of their ids.                                     |
| `nextIds`     | object               | The next unused number for each kind of identifier; see below. |

The empty document has four empty arrays and every counter at `1`.

### Stroke

One continuous mark, from pressing the pointer down to lifting it.

| Field    | Type            | Rules                                                                                                     |
| -------- | --------------- | --------------------------------------------------------------------------------------------------------- |
| `id`     | string          | `s<N>`.                                                                                                   |
| `held`   | boolean         | `true` once a conversion of this stroke has been undone. The app never converts a held stroke on its own. |
| `points` | array of points | At least 2 points.                                                                                        |

A point of a stroke:

| Field    | Type   | Rules                                                                                               |
| -------- | ------ | --------------------------------------------------------------------------------------------------- |
| `x`, `y` | number | Position on the canvas.                                                                             |
| `t`      | number | Milliseconds since the stroke began. At least `0`, and never less than the `t` of the point before. |

Every stroke that was ever drawn and not undone is kept, including the strokes that were converted into flowchart elements. A stroke that no element lists is still part of the sketch and is shown as ink.

### Node

A flowchart node that the app recognized in the sketch.

| Field       | Type             | Rules                                                                                                                                |
| ----------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `id`        | string           | `n<N>`. This is the identifier used in the Mermaid text.                                                                             |
| `shape`     | string           | One of `rectangle`, `rounded`, `diamond`, `circle`, `hexagon`.                                                                       |
| `bounds`    | object           | `{ "x", "y", "width", "height" }`: the place and size of the tidy node. `width` and `height` are greater than `0`. See below.        |
| `label`     | string or null   | A label, or `null` to show the placeholder name `Node <N>`.                                                                          |
| `strokeIds` | array of strings | The strokes this node was made from, in the order they were drawn. At least one; each is the id of a stroke in `strokes`. See below. |

The `bounds` of a node are the bounding box of the strokes that form its outline. For a shape that was drawn turned by more than 15 degrees, they are the bounding box of that outline turned upright about its center: Mermaid has no rotation, so the tidy node is drawn upright, with the size the shape was drawn with.

The `strokeIds` of a node are the strokes that form its outline, together with any strokes that only go over a part of that outline again. Such a stroke belongs to the node, so that no ink is left on top of the tidy shape. The `bounds` therefore need not contain every stroke of the node.

### Connection

A link between two different nodes.

| Field        | Type             | Rules                                                                                                                                                                                                                       |
| ------------ | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`         | string           | `e<N>`.                                                                                                                                                                                                                     |
| `from`, `to` | string           | The ids of two different nodes in `nodes`. For a directed connection, `to` is the node at the arrowhead. Otherwise `from` is the node where the line was started.                                                           |
| `direction`  | string           | One of `directed`, `bidirectional`, `undirected`.                                                                                                                                                                           |
| `label`      | string or null   | A label, or `null` for none.                                                                                                                                                                                                |
| `path`       | array of objects | The line from the `from` end to the `to` end, simplified, as `{ "x", "y" }` positions. At least 2. These positions have no `t`.                                                                                             |
| `strokeIds`  | array of strings | The stroke of the line, then the strokes of the arrowheads converted with it, then the arrowhead strokes that later conversions added, in the order they were added. At least one; each is the id of a stroke in `strokes`. |

A connection can change after it was created. When an arrowhead is drawn on a line that is already a connection, a later conversion _amends_ that connection: it adds the arrowhead strokes to `strokeIds` and changes `direction` and, for a line that gains its only arrowhead at the end it started from, exchanges `from` and `to` and reverses `path`. The `id`, the `label` and the position of the connection in `connections` never change that way.

### Conversion

The record of one automatic conversion. This is the mapping from strokes to flowchart elements: each entry says which strokes became which nodes and connections in one step, and which strokes joined connections that existed already.

| Field                  | Type             | Rules                                                                                                                                                                              |
| ---------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                   | string           | `c<N>`.                                                                                                                                                                            |
| `strokeIds`            | array of strings | Every stroke converted in this step, each listed once: the strokes of the elements it created, as they were created, and the strokes it added to the connections it amended.       |
| `nodeIds`              | array of strings | The nodes created in this step.                                                                                                                                                    |
| `connectionIds`        | array of strings | The connections created in this step.                                                                                                                                              |
| `amendedConnectionIds` | array of strings | The connections created by an earlier conversion to which this step added arrowhead strokes, in the order they have in `connections`, each listed once. Empty when there are none. |

A conversion creates or amends at least one element.

### `nextIds`

| Field        | Type    | Rules                                                            |
| ------------ | ------- | ---------------------------------------------------------------- |
| `stroke`     | integer | Greater than the number of every stroke id in `strokes`.         |
| `node`       | integer | Greater than the number of every node id in `nodes`.             |
| `connection` | integer | Greater than the number of every connection id in `connections`. |
| `conversion` | integer | Greater than the number of every conversion id in `conversions`. |

### Invariants

Besides the rules for single fields, a document satisfies all of the following.

1. Ids match the pattern of their kind, and within each array they appear in strictly increasing order of their numbers. They are therefore unique.
2. Every id in a `strokeIds`, `nodeIds` or `connectionIds` array, and every `from` and `to`, refers to something that exists in the document.
3. Each stroke belongs to at most one element: its id appears in the `strokeIds` of at most one node or connection.
4. The conversions account for every element and for every converted stroke:
   - **4a.** Each node and each connection is created by exactly one conversion: its id appears in the `nodeIds` or `connectionIds` of exactly one conversion.
   - **4b.** Every id in an `amendedConnectionIds` array is a connection that a conversion earlier in `conversions` created. Within one conversion these ids are in the order of `connections`, and none appears twice.
   - **4c.** Every stroke that belongs to an element is listed in the `strokeIds` of exactly one conversion, once. No conversion lists a stroke that belongs to no element.
   - **4d.** Each stroke a conversion lists belongs to an element that this conversion created or amended. Each element it created has at least one of its strokes, and so has each connection it amended.
5. No element lists a stroke whose `held` is `true`.
6. The `from` and `to` of a connection are different nodes.
7. Each counter in `nextIds` is greater than every number in use for its kind.

## `history`

```json
{ "undo": [], "redo": [] }
```

| Field  | Type              | Rules                                                             |
| ------ | ----------------- | ----------------------------------------------------------------- |
| `undo` | array of commands | The steps that produced the document, oldest first.               |
| `redo` | array of commands | The steps that were undone. The next one to redo is the last one. |

A command is one reversible change. Its `kind` field says which of three shapes it has.

<!-- prettier-ignore -->
```json
{ "kind": "addStroke", "stroke": { "id": "s1", "held": false, "points": [] } }
{ "kind": "convert", "conversion": {}, "nodes": [], "connections": [], "amendments": [] }
{ "kind": "setLabel", "elementId": "n1", "before": null, "after": "Start" }
```

| Kind        | Fields                                                                                                                   | Applying it                                                                                                                                                             | Reverting it                                                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `addStroke` | `stroke`: a stroke                                                                                                       | Appends the stroke and adds 1 to the stroke counter.                                                                                                                    | Removes the stroke and subtracts 1 from the stroke counter.                                                                                                            |
| `convert`   | `conversion`: a conversion; `nodes` and `connections`: the elements it created; `amendments`: the connections it amended | Replaces each amended connection by its `after`, appends the created elements and the conversion, clears `held` on the conversion's strokes, and advances the counters. | Removes the created elements and the conversion, replaces each amended connection by its `before`, sets `held` on the conversion's strokes, and restores the counters. |
| `setLabel`  | `elementId`: the id of a node or connection; `before` and `after`: labels                                                | Sets the element's label to `after`.                                                                                                                                    | Sets the element's label to `before`.                                                                                                                                  |

The strokes, nodes, connections and conversions inside commands have the same fields as in `document`.

An entry of `amendments` is one connection as the conversion found it and as it left it:

<!-- prettier-ignore -->
```json
{
  "before": { "id": "e1", "from": "n1", "to": "n2", "direction": "undirected", "label": null, "path": [{ "x": 70, "y": 70 }, { "x": 70, "y": 140 }], "strokeIds": ["s3"] },
  "after": { "id": "e1", "from": "n1", "to": "n2", "direction": "directed", "label": null, "path": [{ "x": 70, "y": 70 }, { "x": 70, "y": 140 }], "strokeIds": ["s3", "s5"] }
}
```

| Field    | Type       | Rules                                                      |
| -------- | ---------- | ---------------------------------------------------------- |
| `before` | connection | The connection as it was in the document before this step. |
| `after`  | connection | The connection as it is after this step.                   |

`amendments` has one entry for each id in `conversion.amendedConnectionIds`, in the same order. In every entry:

1. `after.id` equals `before.id`, and `after.label` equals `before.label`.
2. `after.strokeIds` begins with all of `before.strokeIds`, in the same order, followed by at least one more stroke.
3. `after.from` and `after.to` are the same two nodes as `before.from` and `before.to`, in the same or the opposite order.
4. `after.path` is `before.path`, reversed exactly when the two nodes are in the opposite order.
5. `after.direction` is one that adding arrowheads can produce: from `undirected` to `directed` or `bidirectional`, from `directed` to `directed` or `bidirectional`, and from `bidirectional` to `bidirectional`. The two nodes are in the opposite order only when `before` is `undirected` and `after` is `directed`.

Each command can only be applied to, or reverted from, a document it fits:

- **`addStroke`** applies when the stroke's id is the next stroke id (`s` followed by `nextIds.stroke`) and the stroke is valid. It reverts when the stroke is the last one in `strokes`, with the same id and points, and no element uses it.
- **`convert`** applies when the conversion's id is the next conversion id, the ids of its nodes and connections are the next node and connection ids in order, `nodeIds` and `connectionIds` list exactly those elements in the same order, `amendedConnectionIds` lists exactly the connections of `amendments` in the same order, each `before` is equal, field for field, to the connection with that id in the document, each amendment follows the five rules above, and the resulting document satisfies every invariant. It reverts when the conversion is the last one in `conversions`, its nodes and connections are equal, field for field, to the last ones in `nodes` and `connections`, and each `after` is equal to the connection with that id in the document.
- **`setLabel`** applies when the element exists, its label is `before`, `before` and `after` differ, and `after` is a valid label. Reverting is the same with `before` and `after` exchanged.

Because reverting a conversion sets `held` on its strokes, an `addStroke` command in `redo` records the stroke as it was when it was undone, which may be with `held` set to `true`.

### Consistency with the document

The history must be the history of the document it is saved with:

- Starting from the saved document, reverting the commands of `undo` from the last to the first must succeed at every step and must end at the empty document.
- Starting from the saved document, applying the commands of `redo` from the last to the first must succeed at every step.

A tool that produces a file therefore cannot leave `undo` empty unless the document is empty. The direct way to produce a consistent history is to record the steps that build the document, in order: one `addStroke` for each stroke, one `convert` for each conversion (after the strokes it uses), and one `setLabel` for each label that is set afterwards. A tool that does not need late arrowheads can write every connection in its final form in the conversion that creates it, and leave every `amendedConnectionIds` and `amendments` empty.

## Opening a file: validation

The app refuses a file, tells the user why, and leaves the current drawing untouched when any of the following checks fails. The checks run in this order and stop at the first failure.

| #   | Check                                                                                                                           | Message shown when it fails                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | The file is at most 20 MB (20 × 1024 × 1024 bytes).                                                                             | This file is too large to be a drawing-mermaid result. Choose a file that was saved from this app.                                                                                                                     |
| 1   | The file parses as JSON.                                                                                                        | This file is not a drawing-mermaid result, or it is damaged. Choose a file that was saved from this app.                                                                                                               |
| 2   | The top level is an object whose `format` is `"drawing-mermaid"`.                                                               | This file is not a drawing-mermaid result. Choose a file that was saved from this app.                                                                                                                                 |
| 3   | `version` is `1` or `2`.                                                                                                        | For an integer greater than `2`: This file was made by a newer version of drawing-mermaid. Update the app to open it. Otherwise: This file is damaged and cannot be opened. Your current drawing has not been changed. |
| 4   | The structure matches the description of the file's version exactly: types, required fields, allowed values, no unknown fields. | This file is damaged and cannot be opened. Your current drawing has not been changed.                                                                                                                                  |
| 5   | The document satisfies every field rule and every invariant above.                                                              | This file is damaged and cannot be opened. Your current drawing has not been changed.                                                                                                                                  |
| 6   | The history is consistent with the document, as described above.                                                                | This file is damaged and cannot be opened. Your current drawing has not been changed.                                                                                                                                  |

The version is checked before the structure on purpose: a file from a newer app may contain fields that this version does not describe, and it is reported as newer, not as damaged.

The stored `mermaid` text is checked only for its type (check 4). It is not compared with the document.

## Reading version 1

Version 1 is the format of the first version of the app. The app still opens it. A version 1 file differs from this description in three ways:

- `version` is `1`.
- A node's `shape` is one of `rectangle`, `rounded`, `diamond`, `circle`. There is no `hexagon`.
- A conversion has no `amendedConnectionIds`, and a `convert` command has no `amendments`.

Check 4 holds a version 1 file to exactly that structure: a file that says version 1 and contains a hexagon, an `amendedConnectionIds` or an `amendments` field is refused as damaged. The app never guesses what such a file meant.

After check 4, the app reads a version 1 file as if every conversion had an empty `amendedConnectionIds` and every `convert` command an empty `amendments`. Nothing else is changed. Checks 5 and 6 then apply as for version 2; a document that satisfied invariant 4 of version 1 ("each node and each connection appears in exactly one conversion, and the `strokeIds` of that conversion are exactly the strokes of its elements") satisfies invariants 4a to 4d.

A version 1 file therefore opens with the same strokes, elements, labels, counters and undo and redo steps it was saved with. The file itself is not rewritten when it is opened. Saving the drawing writes a version 2 file.

In version 1, the `bounds` of a node were always the bounding box of all of its strokes, and a connection never changed after it was created. Both statements remain true of every element that a version 1 file contains.

## Round trip

Saving a drawing and opening the resulting file gives back an equal document and an equal history: the same strokes, elements, labels and counters, and the same steps to undo and to redo. A reopened drawing is not marked as having unsaved changes.

## Versioning

- The version increases by 1 whenever a file written by a newer app could be misread by an older app.
- An app either opens an older version correctly or refuses it with a clear message. It never guesses.
- An app refuses any version greater than the one it knows.
- Version 1 was the first version.
- Version 2 added the `hexagon` shape, the `amendedConnectionIds` of a conversion and the `amendments` of a `convert` command. An app that knows only version 1 would take each of them for damage, so it refuses a version 2 file with its message for a newer version.

## A complete example

Two shapes were drawn and converted into a rectangle and a diamond, then a line was drawn between them and converted into a connection without a direction. The rectangle and the connection were given labels. Then an arrowhead was drawn at the lower end of the line: the third conversion amended the connection, which became directed and kept its id and its label. A hexagon was drawn and converted. A sixth stroke was drawn and then undone, so it waits in `redo`.

<!-- prettier-ignore -->
```json
{
  "format": "drawing-mermaid",
  "version": 2,
  "mermaid": "flowchart TD\n    n1[\"Start\"]\n    n2{\"Node 2\"}\n    n3{{\"Node 3\"}}\n    n1 -->|\"yes\"| n2",
  "document": {
    "strokes": [
      { "id": "s1", "held": false, "points": [{ "x": 10, "y": 10, "t": 0 }, { "x": 130, "y": 10, "t": 60 }, { "x": 130, "y": 70, "t": 120 }, { "x": 10, "y": 70, "t": 180 }, { "x": 10, "y": 10, "t": 240 }] },
      { "id": "s2", "held": false, "points": [{ "x": 70, "y": 140, "t": 0 }, { "x": 130, "y": 180, "t": 70 }, { "x": 70, "y": 220, "t": 140 }, { "x": 10, "y": 180, "t": 210 }, { "x": 70, "y": 140, "t": 280 }] },
      { "id": "s3", "held": false, "points": [{ "x": 70, "y": 72, "t": 0 }, { "x": 70, "y": 138, "t": 90 }] },
      { "id": "s4", "held": false, "points": [{ "x": 62, "y": 128, "t": 0 }, { "x": 70, "y": 138, "t": 40 }, { "x": 78, "y": 128, "t": 80 }] },
      { "id": "s5", "held": false, "points": [{ "x": 215, "y": 150, "t": 0 }, { "x": 305, "y": 150, "t": 60 }, { "x": 320, "y": 180, "t": 90 }, { "x": 305, "y": 210, "t": 120 }, { "x": 215, "y": 210, "t": 180 }, { "x": 200, "y": 180, "t": 210 }, { "x": 215, "y": 150, "t": 240 }] }
    ],
    "nodes": [
      { "id": "n1", "shape": "rectangle", "bounds": { "x": 10, "y": 10, "width": 120, "height": 60 }, "label": "Start", "strokeIds": ["s1"] },
      { "id": "n2", "shape": "diamond", "bounds": { "x": 10, "y": 140, "width": 120, "height": 80 }, "label": null, "strokeIds": ["s2"] },
      { "id": "n3", "shape": "hexagon", "bounds": { "x": 200, "y": 150, "width": 120, "height": 60 }, "label": null, "strokeIds": ["s5"] }
    ],
    "connections": [
      { "id": "e1", "from": "n1", "to": "n2", "direction": "directed", "label": "yes", "path": [{ "x": 70, "y": 70 }, { "x": 70, "y": 140 }], "strokeIds": ["s3", "s4"] }
    ],
    "conversions": [
      { "id": "c1", "strokeIds": ["s1", "s2"], "nodeIds": ["n1", "n2"], "connectionIds": [], "amendedConnectionIds": [] },
      { "id": "c2", "strokeIds": ["s3"], "nodeIds": [], "connectionIds": ["e1"], "amendedConnectionIds": [] },
      { "id": "c3", "strokeIds": ["s4"], "nodeIds": [], "connectionIds": [], "amendedConnectionIds": ["e1"] },
      { "id": "c4", "strokeIds": ["s5"], "nodeIds": ["n3"], "connectionIds": [], "amendedConnectionIds": [] }
    ],
    "nextIds": { "stroke": 6, "node": 4, "connection": 2, "conversion": 5 }
  },
  "history": {
    "undo": [
      { "kind": "addStroke", "stroke": { "id": "s1", "held": false, "points": [{ "x": 10, "y": 10, "t": 0 }, { "x": 130, "y": 10, "t": 60 }, { "x": 130, "y": 70, "t": 120 }, { "x": 10, "y": 70, "t": 180 }, { "x": 10, "y": 10, "t": 240 }] } },
      { "kind": "addStroke", "stroke": { "id": "s2", "held": false, "points": [{ "x": 70, "y": 140, "t": 0 }, { "x": 130, "y": 180, "t": 70 }, { "x": 70, "y": 220, "t": 140 }, { "x": 10, "y": 180, "t": 210 }, { "x": 70, "y": 140, "t": 280 }] } },
      {
        "kind": "convert",
        "conversion": { "id": "c1", "strokeIds": ["s1", "s2"], "nodeIds": ["n1", "n2"], "connectionIds": [], "amendedConnectionIds": [] },
        "nodes": [
          { "id": "n1", "shape": "rectangle", "bounds": { "x": 10, "y": 10, "width": 120, "height": 60 }, "label": null, "strokeIds": ["s1"] },
          { "id": "n2", "shape": "diamond", "bounds": { "x": 10, "y": 140, "width": 120, "height": 80 }, "label": null, "strokeIds": ["s2"] }
        ],
        "connections": [],
        "amendments": []
      },
      { "kind": "addStroke", "stroke": { "id": "s3", "held": false, "points": [{ "x": 70, "y": 72, "t": 0 }, { "x": 70, "y": 138, "t": 90 }] } },
      {
        "kind": "convert",
        "conversion": { "id": "c2", "strokeIds": ["s3"], "nodeIds": [], "connectionIds": ["e1"], "amendedConnectionIds": [] },
        "nodes": [],
        "connections": [
          { "id": "e1", "from": "n1", "to": "n2", "direction": "undirected", "label": null, "path": [{ "x": 70, "y": 70 }, { "x": 70, "y": 140 }], "strokeIds": ["s3"] }
        ],
        "amendments": []
      },
      { "kind": "setLabel", "elementId": "n1", "before": null, "after": "Start" },
      { "kind": "setLabel", "elementId": "e1", "before": null, "after": "yes" },
      { "kind": "addStroke", "stroke": { "id": "s4", "held": false, "points": [{ "x": 62, "y": 128, "t": 0 }, { "x": 70, "y": 138, "t": 40 }, { "x": 78, "y": 128, "t": 80 }] } },
      {
        "kind": "convert",
        "conversion": { "id": "c3", "strokeIds": ["s4"], "nodeIds": [], "connectionIds": [], "amendedConnectionIds": ["e1"] },
        "nodes": [],
        "connections": [],
        "amendments": [
          {
            "before": { "id": "e1", "from": "n1", "to": "n2", "direction": "undirected", "label": "yes", "path": [{ "x": 70, "y": 70 }, { "x": 70, "y": 140 }], "strokeIds": ["s3"] },
            "after": { "id": "e1", "from": "n1", "to": "n2", "direction": "directed", "label": "yes", "path": [{ "x": 70, "y": 70 }, { "x": 70, "y": 140 }], "strokeIds": ["s3", "s4"] }
          }
        ]
      },
      { "kind": "addStroke", "stroke": { "id": "s5", "held": false, "points": [{ "x": 215, "y": 150, "t": 0 }, { "x": 305, "y": 150, "t": 60 }, { "x": 320, "y": 180, "t": 90 }, { "x": 305, "y": 210, "t": 120 }, { "x": 215, "y": 210, "t": 180 }, { "x": 200, "y": 180, "t": 210 }, { "x": 215, "y": 150, "t": 240 }] } },
      {
        "kind": "convert",
        "conversion": { "id": "c4", "strokeIds": ["s5"], "nodeIds": ["n3"], "connectionIds": [], "amendedConnectionIds": [] },
        "nodes": [
          { "id": "n3", "shape": "hexagon", "bounds": { "x": 200, "y": 150, "width": 120, "height": 60 }, "label": null, "strokeIds": ["s5"] }
        ],
        "connections": [],
        "amendments": []
      }
    ],
    "redo": [
      { "kind": "addStroke", "stroke": { "id": "s6", "held": false, "points": [{ "x": 400, "y": 40, "t": 0 }, { "x": 440, "y": 44, "t": 50 }] } }
    ]
  }
}
```
