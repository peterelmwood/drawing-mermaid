# Contract: Mermaid Output

**Date**: 2026-12-05 | **Covers**: FR-019 to FR-028

The generator is a pure function from a document to Mermaid flowchart text. This contract fixes the exact text so that it is stable, testable and safe to copy.

## Shape of the text

```text
flowchart <DIR>
    <node line>            one per node, in node id order
    ...
    <connection line>      one per connection, in connection id order
    ...
```

- Lines are joined with a single line feed (`\n`). There is no trailing line feed.
- Every line after the first is indented with four spaces.
- `<DIR>` is `TD` or `LR` (see Direction).
- When the document has no nodes, there is no text at all: the generator returns nothing, and the UI shows guidance instead (FR-024).

## Node lines

| Shape | Line |
| --- | --- |
| rectangle | `n1["<label>"]` |
| rounded | `n1("<label>")` |
| diamond | `n1{"<label>"}` |
| circle | `n1(("<label>"))` |

`<label>` is the node's label if it has one, otherwise its placeholder `Node <N>`, escaped as described below. The identifier is the node's id unchanged.

## Connection lines

| Direction | Without label | With label |
| --- | --- | --- |
| directed | `n1 --> n2` | `n1 -->\|"<label>"\| n2` |
| bidirectional | `n1 <--> n2` | `n1 <-->\|"<label>"\| n2` |
| undirected | `n1 --- n2` | `n1 ---\|"<label>"\| n2` |

The left identifier is the connection's `from` node and the right one is its `to` node. Several connections between the same pair of nodes produce one line each.

## Direction

Let `H` be the sum, over all connections, of the absolute horizontal distance between the centers of the two connected nodes, and `V` the same for vertical distance. `<DIR>` is `LR` when `H > V`, and `TD` otherwise, including when there are no connections (FR-021).

## Label escaping

Labels are always written inside double quotes. Each character of the label is written as follows:

- letters and digits (any script), the space character, and these punctuation characters are written unchanged: `. , ? ! ' - _ / + = ( ) %`
- every other character is written as `#<N>;` where `<N>` is the character's Unicode code point in decimal.

Examples:

| Label as typed | Emitted |
| --- | --- |
| `Is it valid?` | `"Is it valid?"` |
| `Say "hi"` | `"Say #34;hi#34;"` |
| `a < b & c` | `"a #60; b #38; c"` |
| `#1 [draft]` | `"#35;1 #91;draft#93;"` |
| `Step 2: check` | `"Step 2#58; check"` |

The colon is encoded because Mermaid's own entity handling drops the semicolon of an entity code that follows a colon on certain lines; encoding it removes the case entirely.

## Guarantees

1. **Valid**: for every valid document with at least one node, Mermaid's parser accepts the text as a flowchart (FR-020).
2. **Complete and minimal**: exactly one node line per node and one connection line per connection, and no other statements (FR-020).
3. **Deterministic**: equal documents produce identical text (FR-022).
4. **Stable identifiers**: identifiers in the text are the element ids, which never change (FR-022).
5. **Faithful labels**: when rendered, each label displays the characters the user typed (FR-027).

## Example

A rectangle joined by an arrow to a diamond, which is joined back by a labelled arrow and onward by a plain line to a circle, drawn top to bottom:

```mermaid
flowchart TD
    n1["Start"]
    n2{"Valid?"}
    n3(("Node 3"))
    n1 --> n2
    n2 -->|"no"| n1
    n2 --- n3
```
