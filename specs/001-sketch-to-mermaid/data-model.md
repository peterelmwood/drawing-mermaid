# Data Model: Baseline Sketch-to-Mermaid Converter

**Date**: 2026-12-05 | **Plan**: [plan.md](plan.md) | **Spec**: [spec.md](spec.md)

All values are immutable. Coordinates are CSS pixels in canvas space, with the origin at the top-left of the canvas. The serialized form of these entities is specified in [contracts/saved-result-format.md](contracts/saved-result-format.md).

## Entities

### Point

| Field | Type | Rules |
| --- | --- | --- |
| `x`, `y` | number | finite |
| `t` | number | milliseconds since the stroke began; finite, `≥ 0`, non-decreasing along a stroke |

### Stroke

One continuous mark from pointer down to pointer up (FR-002).

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | `s<N>`, unique, assigned in drawing order |
| `points` | Point[] | at least 2 points |
| `held` | boolean | `true` once a conversion of this stroke has been undone; held strokes are never eligible for conversion (FR-034) |

A stroke is **converted** when an element lists its id, **held** when `held` is true, and **eligible** otherwise. A stroke is never both converted and held.

### Node

A converted flowchart node (FR-010).

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | `n<N>`, unique, never changes (FR-022) |
| `shape` | `rectangle` \| `rounded` \| `diamond` \| `circle` | |
| `bounds` | `{ x, y, width, height }` | bounding box of its strokes; `width`, `height` > 0 (FR-016) |
| `label` | string \| null | `null` means "show the placeholder"; otherwise 1 to 100 characters, single line, trimmed (FR-027, FR-028) |
| `strokeIds` | string[] | at least one; each refers to an existing stroke (FR-018) |

The placeholder name is derived, not stored: `Node <N>` where `<N>` is the number in the node's id (FR-025).

### Connection

A converted link between two different nodes (FR-012).

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | `e<N>`, unique, never changes |
| `from`, `to` | string | ids of two different existing nodes. For a directed connection, `to` is the node at the arrowhead. Otherwise `from` is the node where the shaft stroke began |
| `direction` | `directed` \| `bidirectional` \| `undirected` | |
| `label` | string \| null | `null` means no label; otherwise 1 to 100 characters, single line, trimmed |
| `path` | `{ x, y }[]` | the shaft from the `from` end to the `to` end, simplified, for tidy drawing and hit testing; at least 2 points |
| `strokeIds` | string[] | the shaft stroke and any arrowhead strokes; at least one |

### Conversion

The record of one automatic conversion: the stroke-to-element mapping for that step (Principle II, FR-031).

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | `c<N>`, unique |
| `strokeIds` | string[] | every stroke converted in this step; equals the union of its elements' `strokeIds` |
| `nodeIds` | string[] | nodes created in this step |
| `connectionIds` | string[] | connections created in this step |

A conversion creates at least one element.

### Document

| Field | Type | Rules |
| --- | --- | --- |
| `strokes` | Stroke[] | in drawing order |
| `nodes` | Node[] | in id order |
| `connections` | Connection[] | in id order |
| `conversions` | Conversion[] | in id order |
| `nextIds` | `{ stroke, node, connection, conversion }` | positive integers; each is greater than every number already used for that kind |

The empty document has no strokes, nodes, connections or conversions, and all counters at 1.

**Invariants** (checked by `validateDocument`, used on load and in property tests):

1. Ids are unique within each kind and match their prefix pattern.
2. Every id in any `strokeIds`, `nodeIds`, `connectionIds`, `from` or `to` refers to an existing entity.
3. Each stroke id appears in at most one element's `strokeIds` (FR-018).
4. Every element appears in exactly one conversion, and that conversion's `strokeIds` is the union of its elements' `strokeIds`.
5. No held stroke is referenced by any element.
6. A connection's `from` and `to` differ (FR-015).
7. `nextIds` exceeds every used number.

### Command

A reversible change (FR-029). Commands are the units of undo and redo.

| Kind | Payload | `apply` | `revert` |
| --- | --- | --- | --- |
| `addStroke` | `stroke` | appends the stroke; advances the stroke counter | removes the stroke; restores the counter |
| `convert` | `conversion`, `nodes`, `connections` | adds the elements and the conversion; clears `held` on its strokes; advances the counters | removes the elements and the conversion; sets `held` on its strokes; restores the counters |
| `setLabel` | `elementId`, `before`, `after` | sets the element's label to `after` | sets it to `before` |

`apply` and `revert` are pure and total: given a document that does not meet a command's preconditions (for example, the stroke already exists), they return an error value, not a damaged document.

**Laws** (property-tested):

- `apply(revert(apply(d, c), c), c)` equals `apply(d, c)` (redo restores exactly: FR-032).
- `revert(apply(d, c), c)` equals `d`, except that for `convert` the conversion's strokes are held (FR-030, FR-034).
- The set of stroke ids only changes through `addStroke` (no stroke is ever lost: SC-003).

### History

| Field | Type | Rules |
| --- | --- | --- |
| `undo` | Command[] | most recent last |
| `redo` | Command[] | next to redo last |

Performing a new command pushes it on `undo` and empties `redo` (FR-033). Undo moves the last `undo` command to `redo` after reverting it; redo does the opposite after applying it.

### Session

The state of the running app for one drawing. This is what the spec calls a Result: the Document together with its History is what gets saved and reopened.

| Field | Type | Rules |
| --- | --- | --- |
| `document` | Document | valid at all times |
| `history` | History | consistent with `document`: reverting all of `undo` yields the empty document |
| `dirty` | boolean | set by any change, undo or redo; cleared by save, open and new (FR-042) |

### Settings

Device preferences, not part of a saved result (FR-045).

| Field | Type | Rules |
| --- | --- | --- |
| `pauseMs` | integer | 500 to 10000; default 1500 (FR-044). Invalid input is rejected and the previous value kept (FR-046) |

## State transitions

### Stroke lifecycle

```mermaid
stateDiagram-v2
    [*] --> Eligible: addStroke
    Eligible --> Converted: convert (apply)
    Converted --> Held: convert (revert, i.e. undo)
    Held --> Converted: convert (apply again, i.e. redo)
    Eligible --> [*]: addStroke (revert, i.e. undo)
    Held --> [*]: addStroke (revert, i.e. undo)
```

### Conversion scheduler

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Drawing: stroke begins
    Waiting --> Drawing: stroke begins (wait cancelled)
    Drawing --> Waiting: stroke ends (start pause timer)
    Drawing --> Idle: stroke cancelled or too small (FR-004)
    Waiting --> Idle: pause elapses (run conversion once)
    Waiting --> Idle: undo, redo, new, or open (wait cancelled)
```

The scheduler never runs a conversion in the `Drawing` state (FR-007), and undo and redo never start one (FR-035). A change to `pauseMs` applies to the next wait that starts (FR-045).

## Derived values

- **Mermaid text**: a pure function of `nodes` and `connections`; `null` when there are no nodes (FR-024). See [contracts/mermaid-output.md](contracts/mermaid-output.md).
- **Sketch layer**: the strokes that are not converted (eligible or held), drawn as ink.
- **Diagram layer**: nodes drawn as tidy shapes in their `bounds`, connections drawn along their `path`.
- **Can undo / can redo**: whether the respective stack is non-empty (FR-036).
