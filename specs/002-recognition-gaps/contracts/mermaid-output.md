# Contract: Mermaid Output (changes)

**Date**: 2026-12-08 | **Covers**: FR-052, FR-058

The [Mermaid output contract of 001](../../001-sketch-to-mermaid/contracts/mermaid-output.md) stays in force. This feature adds one node line and states what an amended connection does to the text.

## Node lines

| Shape | Line |
| --- | --- |
| hexagon | `n1{{"<label>"}}` |

`<label>` is the node's label or its placeholder, quoted and escaped exactly as for the other shapes. Braces inside a label are already written as entity codes by the escaping rule, so a label cannot close the node early.

## Connection lines

A connection changed by a late arrowhead is written from its current `from`, `to`, `direction` and `label`, on the same line of the text as before: connections are written in the order of their ids, and an amendment does not change the id.

| Before | Late arrowhead at | After |
| --- | --- | --- |
| `n1 --- n2` | the `n2` end | `n1 --> n2` |
| `n1 --- n2` | the `n1` end | `n2 --> n1` |
| `n1 --- n2` | both ends | `n1 <--> n2` |
| `n1 --> n2` | the `n1` end | `n1 <--> n2` |
| `n1 -->\|"yes"\| n2` | the `n1` end | `n1 <-->\|"yes"\| n2` |

## Direction

Unchanged. The overall direction is computed from the distances between connected nodes, which an amendment does not alter.

## Guarantees

Unchanged, and they extend to the new line: the text is always accepted by Mermaid's parser, with a hexagon node present, for every label (001 FR-020, FR-027).

## Example

A hexagon and a rectangle, joined by a plain line that later received an arrowhead at the rectangle:

```text
flowchart TD
    n1{{"Node 1"}}
    n2["Node 2"]
    n1 --> n2
```
