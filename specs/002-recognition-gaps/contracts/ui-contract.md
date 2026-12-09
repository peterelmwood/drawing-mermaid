# Contract: User Interface (changes)

**Date**: 2026-12-08 | **Covers**: FR-053, FR-055, FR-059, FR-069

The [user interface contract of 001](../../001-sketch-to-mermaid/contracts/ui-contract.md) stays in force. No region, command, shortcut, setting or data hook is added or removed.

## Tidy elements

- **Hexagon**: drawn inside the node's box with six corners: the middles of the left and right sides, and four corners on the top and bottom sides, each set in from the box's corner by a quarter of the box's height, and by no more than a quarter of its width. Its label is centered and may use the width between the slanted sides.
- **Shape drawn at an angle**: the tidy node is upright, in the node's box (data model, Node `bounds`). Nothing on the canvas shows the angle it was drawn at.
- **Connection changed by a late arrowhead**: its tidy line gains the arrowhead at the end or ends its direction now says, and the arrowhead's ink disappears from the sketch layer, as for every converted stroke.
- **Absorbed stroke**: disappears from the sketch layer with the rest of its node's strokes.

Double-clicking a hexagon opens its label editor, and a connection's line is trimmed at a hexagon's edge, as for the other shapes.

## Conversion feedback

The status region still announces every conversion. Amended connections are counted separately from created ones:

| The conversion | Message |
| --- | --- |
| created 2 shapes and 1 connection | Converted 2 shapes and 1 connection. |
| created 1 shape and updated 1 connection | Converted 1 shape and updated 1 connection. |
| only updated 1 connection | Updated 1 connection. |
| only updated 2 connections | Updated 2 connections. |
| created 1 shape and 1 connection and updated 1 connection | Converted 1 shape and 1 connection, and updated 1 connection. |

Undoing such a conversion uses the existing message: "Undid the conversion. Your strokes are back and will stay as you drew them."

## Files

A file saved by a newer format version than the app knows is refused with the existing message for newer versions. A version 1 file opens without any message beyond the usual "Opened <name>."
