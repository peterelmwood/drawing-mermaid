# Data Model: Close the Recognition Gaps

**Date**: 2026-12-08 | **Plan**: [plan.md](plan.md)

This feature changes the [data model of 001](../001-sketch-to-mermaid/data-model.md) in four places. Everything not mentioned here is unchanged: Point, Stroke, History, Session, Settings, the stroke lifecycle and the conversion scheduler.

## Entities

### Node (changed)

| Field | Change |
| --- | --- |
| `shape` | one more value: `rectangle` \| `rounded` \| `diamond` \| `circle` \| `hexagon` (FR-057) |
| `bounds` | the place and size of the tidy node. For a shape recognized within 15 degrees of upright: the bounding box of the strokes that form its outline, as before. For a shape recognized at a greater angle: the bounding box of that outline after it has been straightened about the center of the drawing (FR-069). Strokes absorbed into the node do not affect it (FR-066) |
| `strokeIds` | the strokes that form the outline, and any strokes absorbed because they run along it (FR-064), together in drawing order |

### Connection (changed)

The fields are unchanged. What changes is that a connection's `direction`, `from`, `to`, `path` and `strokeIds` can be replaced after it was created, by an amendment in a later conversion (FR-050 to FR-054). Its `id`, its `label` and its position in `connections` cannot be changed that way (FR-052).

`strokeIds` is the shaft stroke, then the arrowhead strokes converted with it, then the arrowhead strokes added by amendments in the order of those amendments.

### ConnectionAmendment (new)

One existing connection as changed by a conversion.

| Field | Type | Rules |
| --- | --- | --- |
| `before` | Connection | the connection as it was in the document before this conversion |
| `after` | Connection | the connection as it is after this conversion |

Rules, checked when the command is applied:

1. `after.id` equals `before.id`, and `after.label` equals `before.label`.
2. `after.strokeIds` begins with all of `before.strokeIds`, in the same order, followed by at least one more stroke.
3. `after.from` and `after.to` are the same two nodes as `before.from` and `before.to`, in the same or the opposite order.
4. `after.path` is `before.path`, reversed exactly when the two nodes are in the opposite order.
5. `after.direction` is one that adding arrowheads can produce: from `undirected` to `directed` or `bidirectional`; from `directed` to `directed` (same order of nodes only) or `bidirectional`; from `bidirectional` to `bidirectional`. The two nodes are in the opposite order only when `before` is `undirected` and `after` is `directed`.

### Conversion (changed)

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | unchanged |
| `strokeIds` | string[] | every stroke converted in this step: the strokes of the elements it created (as they were created) and the strokes it added to the connections it amended, each listed once |
| `nodeIds` | string[] | unchanged: nodes created in this step |
| `connectionIds` | string[] | unchanged: connections created in this step |
| `amendedConnectionIds` | string[] | **new**: connections created by an earlier conversion to which this step added strokes, in the order they appear in `connections`; no id twice; none that this step created |

A conversion creates or amends at least one element (it was: creates at least one element).

### Document (changed invariants)

The fields are unchanged. Invariant 4 of 001 ("every element appears in exactly one conversion, and that conversion's `strokeIds` is the union of its elements' `strokeIds`") is replaced by these, checked by `validateDocument`:

4a. Every node and every connection is created by exactly one conversion: it appears in exactly one conversion's `nodeIds` or `connectionIds`.

4b. Every id in `amendedConnectionIds` is a connection created by a conversion earlier in `conversions`.

4c. Every stroke that belongs to an element is listed in exactly one conversion's `strokeIds`, and no conversion lists a stroke that belongs to no element.

4d. Each stroke a conversion lists belongs to an element that this conversion created or amended. Each element it created owns at least one of its strokes, and each connection it amended owns at least one of its strokes.

The other invariants (1 to 3 and 5 to 7) are unchanged. A document saved by the first version satisfies 4a to 4d with every `amendedConnectionIds` empty.

### Command (changed)

| Kind | Payload | `apply` | `revert` |
| --- | --- | --- | --- |
| `convert` | `conversion`, `nodes`, `connections`, and **new**: `amendments` (ConnectionAmendment[]) | as before, and replaces each amended connection, in place, by its `after` | as before, and replaces each amended connection, in place, by its `before`; the conversion's strokes, the added arrowhead strokes among them, become held |

Preconditions added to `apply`: `conversion.amendedConnectionIds` lists the ids of `amendments` in order; each `before` equals, field for field, the connection with that id in the document; each amendment satisfies the rules above; `nodes`, `connections` and `amendments` are not all empty.

Precondition added to `revert`: each `after` equals, field for field, the connection with that id in the document.

`addStroke` and `setLabel` are unchanged. Because history is a stack, a label change made after an amendment is undone before the amendment, so the `after` of the amendment and the document agree when it is reverted.

**Laws** (property-tested, as in 001, now over sessions that include amendments and hexagons):

- `apply(revert(apply(d, c), c), c)` equals `apply(d, c)` (FR-054, 001 FR-032).
- `revert(apply(d, c), c)` equals `d`, except that the conversion's strokes are held (FR-054, 001 FR-034).
- The set of stroke ids only changes through `addStroke` (FR-075, 001 SC-003).
- An amendment never changes the number or the order of `connections`, nor any connection's `id` or `label` (FR-052).

## Recognition values (not stored)

These exist only during one recognition pass.

| Value | Fields | Meaning |
| --- | --- | --- |
| Shape fit | `shape`, `exponent`, `deviation`, and **new**: `tilt` (radians), `straightened` (`bounds`, `pivot`, or nothing) | what an outline is, the tilt at which it was read, and, for a shape read at more than 15 degrees, the bounding box of the outline straightened by that tilt about `pivot` |
| Fit refusal | reason: `open` \| `small` \| `winding` \| `poor` \| `ambiguous` \| **new** `polygon` | `polygon`: straight-sided, with five or more corners that are no hexagon (FR-061; research R12 gives the full test) |
| Polygon reading | `corners`, `roundness`, `sideRoundness`, `nextSideRoundness`, `residual`, `sideRatio`, `sameTurn`, `smallestTurn` | the outline read as a polygon ([research R12](research.md#r12-the-polygon-reading-hexagons-accepted-other-polygons-refused)) |
| Node box, for attaching lines | `id`, `bounds`, and **new**: optional `turn` (`pivot`, `radians`) | a node as connection recognition sees it. With `turn`, a line end is turned back about `pivot` before it is tested against `bounds` (FR-070). Only shapes recognized in the current pass at more than 15 degrees have it |
| Found amendment | `id` of the connection, its new arrowhead `strokes` in drawing order, `headAtFrom`, `headAtTo` | what recognition found for an existing connection, before the amended connection is built ([research R11](research.md#r11-a-late-arrowhead-amends-the-connection-inside-the-conversion)) |

## State transitions

### Stroke lifecycle

Unchanged. A late arrowhead's stroke and an absorbed stroke go from Eligible to Converted when the conversion is applied and to Held when it is reverted, like every other converted stroke.

### Connection direction through amendments

```mermaid
stateDiagram-v2
    [*] --> undirected: convert (line without arrowhead)
    [*] --> directed: convert (line with one arrowhead)
    [*] --> bidirectional: convert (line with two arrowheads)
    undirected --> directed: amend (arrowhead at one end)
    undirected --> bidirectional: amend (arrowheads at both ends)
    directed --> bidirectional: amend (arrowhead at the other end)
    directed --> directed: amend (more strokes at the same end)
    bidirectional --> bidirectional: amend (more strokes at either end)
```

Reverting an amendment follows the same arrow backwards. No transition removes an arrowhead other than undo.

## Derived values

- **Mermaid text**: a hexagon node is written as in [contracts/mermaid-output.md](contracts/mermaid-output.md). An amended connection is written from its current fields, in its unchanged position.
- **Diagram layer**: a hexagon node is drawn as the tidy hexagon of [contracts/ui-contract.md](contracts/ui-contract.md) in its `bounds`.
