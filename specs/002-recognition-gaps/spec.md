# Feature Specification: Close the Recognition Gaps

**Feature Branch**: `002-recognition-gaps`

**Created**: 2026-12-08

**Status**: Draft

**Input**: User description: "Close the known recognition gaps of the sketch-to-Mermaid converter (feature 001). Four behaviours, each chosen by the project owner on 2026-12-08: (1) an arrowhead drawn on a line that was already converted joins that connection, as its own undoable step; (2) a shape in which a side was drawn over twice is still recognised, and the retraced stroke is absorbed into the node; (3) a hexagon becomes a Mermaid hexagon node, and any other closed polygon that is none of the known shapes stays as ink instead of being read as a circle; (4) a shape that is clearly longer than it is wide is recognised at any angle, while a near-square shape keeps the rule of roughly 15 degrees from upright. Constraints: every new behaviour gets sketches in the accuracy corpus and the existing corpus result must not regress; conversion stays within its time budget; mutation score on core logic stays at 80 or better; files saved by the first version must still open correctly; conversion stays automatic and every conversion stays undoable."

This feature builds on [001-sketch-to-mermaid](../001-sketch-to-mermaid/spec.md). Requirement and success-criterion numbers continue from that specification (it ends at FR-049 and SC-008), so that every identifier is unique across the project. Everything the first specification requires stays in force unless this one says otherwise. In the user stories a "link" is what the requirements call a connection, and an "arrow" is a directed connection.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Add an arrowhead to a line that was already converted (Priority: P1)

A person draws a line between two shapes and stops to think. The pause elapses and the line becomes a plain link. They then draw the arrowhead they had meant to add. At the next pause the arrowhead joins the link that is already there: the link becomes an arrow in the Mermaid text and on the canvas, and the arrowhead's ink is replaced by the tidy arrow. If that was not what they wanted, one undo puts the link back as it was and gives the arrowhead back as ink.

**Why this priority**: With the default pause of 1.5 seconds, drawing the line first and the head a moment later is an ordinary way to draw an arrow. Today the result is silently wrong for the user's intent (an undirected link with stray ink on it), and there is no way to correct it short of undoing the link and drawing it again faster.

**Independent Test**: Draw two shapes and a plain line between them, wait for the conversion, draw an arrowhead on one end of the line, wait again, and confirm that the same link is now directed toward that end, that the arrowhead's ink is gone, and that one undo restores the plain link and the arrowhead's ink.

**Acceptance Scenarios**:

1. **Given** an undirected link between two nodes, **When** the user draws an arrowhead at the end of its line that is on the second node and pauses, **Then** the same link (same identifier, same label) is directed toward the second node, the Mermaid text shows an arrow in place of the plain line, and the arrowhead's strokes are no longer shown as ink.
2. **Given** an undirected link, **When** the user draws an arrowhead at the end where the line was begun and pauses, **Then** the link is directed toward the node at that end.
3. **Given** a directed link, **When** the user draws an arrowhead at its other end and pauses, **Then** the link becomes bidirectional.
4. **Given** an undirected link, **When** the user draws arrowheads at both ends before pausing, **Then** the link becomes bidirectional in one step.
5. **Given** a link that a late arrowhead has just changed, **When** the user undoes once, **Then** the link has the direction it had before, the arrowhead's strokes are shown again exactly as drawn, and the link's label is unchanged.
6. **Given** that undo, **When** the user keeps drawing and later pauses trigger conversions, **Then** the arrowhead's strokes stay as ink and the link's direction does not change again because of them.
7. **Given** that undo, **When** the user redoes, **Then** the link has exactly the direction, identifier, label and strokes it had before the undo.
8. **Given** a link changed by a late arrowhead, **When** the result is saved and reopened, **Then** the link, its direction and its strokes are as they were, and undoing still restores the earlier direction and the arrowhead's ink.
9. **Given** a link with a label, **When** a late arrowhead changes its direction, **Then** the label is kept.

---

### User Story 2 - Draw a hexagon, and never get a wrong shape for another polygon (Priority: P2)

A person draws a hexagon for a preparation step. The app recognizes it as a hexagon: a tidy hexagon replaces the strokes and the Mermaid text contains a hexagon node. When they draw some other polygon the app has no node for, such as a pentagon or an octagon, the app does not pretend it is a circle: the strokes stay as ink.

**Why this priority**: Reading a hexagon or an octagon as a circle is a wrong answer given with confidence, which is the failure the project's accuracy principle rules out. Mermaid flowcharts have a hexagon node, so the commonest of these outlines can be given its correct meaning instead of only being refused.

**Independent Test**: Draw a hexagon and pause: the Mermaid text contains one hexagon node. Draw a pentagon and an octagon and pause: both stay as ink and the Mermaid text is unchanged.

**Acceptance Scenarios**:

1. **Given** an empty canvas, **When** the user draws a closed outline with six straight sides and pauses, **Then** the strokes are replaced by a tidy hexagon in the same place and the Mermaid output contains exactly one hexagon node.
2. **Given** a hexagon drawn with its points to the left and right, another with its points at the top and bottom, and another turned somewhere between, **When** the user pauses, **Then** each becomes a hexagon node.
3. **Given** a hexagon drawn with several strokes, **When** the last stroke closes the outline and the user pauses, **Then** it becomes one hexagon node linked to all of those strokes.
4. **Given** a closed outline with five, seven or eight straight sides, or a triangle, or a star, **When** the user pauses, **Then** the strokes stay as ink and no node is created for them.
5. **Given** a circle or an ellipse drawn as unevenly as the first version accepts, **When** the user pauses, **Then** it still becomes a circle node.
6. **Given** a hexagon node, **When** the user draws a line with an arrowhead from it to another node, labels the hexagon, undoes and redoes, **Then** the hexagon behaves like every other node in each of these.
7. **Given** a result that contains a hexagon node, **When** it is saved and reopened, **Then** the hexagon node, its strokes and its Mermaid text are as they were.

---

### User Story 3 - Go over a side twice and still get the shape (Priority: P3)

A person draws a box with several strokes and goes over one side a second time because the first attempt was faint or crooked. The app recognizes the box as it would have without the extra stroke. The extra stroke becomes part of the node, so nothing is left lying on top of the tidy shape.

**Why this priority**: Going over a line is a natural drawing habit. Today it can leave the whole shape as ink permanently, because the two overlapping strokes are tried together once, fail, and are never tried again with the strokes that complete the shape. Nothing wrong is converted, so this is a missed conversion and not a wrong one, which places it after the first two stories.

**Independent Test**: Draw three sides of a rectangle, draw the fourth side twice, and pause. Confirm that one rectangle node appears, that all five strokes are linked to it, and that no ink remains on it.

**Acceptance Scenarios**:

1. **Given** a rectangle drawn with one stroke per side, with one side drawn twice, **When** the user pauses, **Then** one rectangle node is created and all five strokes are linked to it.
2. **Given** the same strokes drawn in any order, including the two overlapping strokes first, **When** the user pauses after the last one, **Then** the result is the same.
3. **Given** two overlapping strokes drawn before a pause, with nothing else of the shape yet drawn, **When** the user draws the remaining sides after the pause and pauses again, **Then** the shape is recognized and all of its strokes, including both overlapping ones, are linked to it.
4. **Given** a shape recognized in a conversion together with a stroke that crosses its inside, or that starts on its outline and leads away from it, **When** the conversion happens, **Then** that stroke is not absorbed into the node: it is treated as any other stroke is (a connection if it joins two nodes, ink otherwise).
5. **Given** a node that absorbed a retraced stroke, **When** the user undoes that conversion, **Then** every one of its strokes, the retraced one included, is shown again exactly as drawn.

---

### User Story 4 - Draw a long shape at an angle (Priority: P4)

A person draws a long box or a long ellipse at a slant, perhaps because the tablet is turned or because the diagram runs diagonally. The app recognizes the shape for what it is. Because a Mermaid flowchart has no rotated nodes, the tidy node is drawn upright in the same place.

**Why this priority**: The first version asks for shapes within about 15 degrees of upright. A long shape shows unmistakably which way it is turned, so that limit is not needed for it. The limit stays for near-square shapes, where it carries meaning: a square on its corner is how people draw a diamond.

**Independent Test**: Draw a rectangle about twice as long as it is wide, turned by about 40 degrees, and pause. Confirm one rectangle node appears, upright, centered where the drawing was. Draw a square turned onto its corner and confirm it is still a diamond.

**Acceptance Scenarios**:

1. **Given** an empty canvas, **When** the user draws a long rectangle turned by 30, 45 or 60 degrees and pauses, **Then** the Mermaid output contains one rectangle node.
2. **Given** each of the other shapes drawn long and turned (rounded rectangle, ellipse, diamond, hexagon), **When** the user pauses, **Then** the Mermaid output contains one node of the matching shape.
3. **Given** a long shape recognized at an angle, **When** it is converted, **Then** the tidy node is upright, has the length and width of the shape that was drawn, is centered where the drawing was centered, and lies along whichever of horizontal and vertical is nearer to the direction it was drawn in.
4. **Given** a square turned onto its corner (by about 45 degrees), **When** the user pauses, **Then** it is a diamond node, as in the first version.
5. **Given** a near-square shape turned by an amount that is neither roughly upright nor roughly on its corner, **When** the user pauses, **Then** it is treated exactly as in the first version.
6. **Given** a long shape drawn at an angle and a line drawn in the same pause from its outline to another node, **When** the user pauses, **Then** the line becomes a connection to that node.

---

### Edge Cases

- **Second barb of an arrowhead drawn late**: a late stroke that fits an end of a link that already has an arrowhead at that end joins the link's strokes and leaves the direction as it is. It is still an undoable change.
- **Late arrowhead and new elements in the same pause**: they are converted together, as one conversion and one undo step (001 FR-031).
- **Late arrowhead near two links**: it joins the one link end it fits best; when it fits none confidently it stays as ink.
- **Arrowhead on a line that is ink**: a line that is not a connection (it joins nothing, or its conversion was undone) is not changed by an arrowhead. If the line later becomes a connection in the same conversion that considers the arrowhead, the arrowhead counts, as in the first version.
- **Arrowhead left as ink by the first version**: every conversion considers all eligible strokes (001 FR-008). After a file from the first version is opened, an arrowhead that was left as ink on a converted link joins that link at the next conversion, as an undoable step. Opening a file does not itself convert anything.
- **Undo order**: undo walks back one step at a time, so the step that added a late arrowhead is undone before the conversion that created the link.
- **Shapes converted by the first version**: an element that was already converted is never recognized again. A hexagon that the first version converted to a circle stays a circle until the user undoes that conversion.
- **Hexagon turned to any angle**: still a hexagon; its tidy node has points to the left and right.
- **Six-sided outline that is not a hexagon**: an outline with six corners that bends inward (an L or an arrow shape, for example) is not a hexagon and stays as ink.
- **Four-sided outline that is neither a rectangle nor a diamond** (a trapezoid or a clearly slanted parallelogram): treated as in the first version, except that it is never read as a circle.
- **Not sure between a round shape and a polygon**: when the rules cannot decide confidently whether an outline is round or has corners, the strokes are not converted (001 edge case "Ambiguous shape").
- **Stroke drawn along a node that is already converted**: it is not absorbed; absorbing applies to strokes considered in the same conversion as the shape. It stays as ink unless it is something else in its own right.
- **Whole outline drawn twice**: two complete outlines drawn over each other, or one stroke that goes around twice, are treated as in the first version and are not converted.
- **Retraced stroke that also fits a connection**: a stroke that joins two different nodes is a connection and is never absorbed into a shape.
- **Long shape turned by exactly 45 degrees**: the tidy node is drawn horizontally.
- **Shape that is neither clearly long nor near-square**: the app uses the reading it is confident of, and when it is confident of none the strokes stay as ink.
- **Tilted shape near other nodes**: whether a shape is drawn around another (001 FR-015) is judged from the strokes as drawn, not from the upright tidy node.

## Requirements *(mandatory)*

### Functional Requirements

**Arrowhead added to a converted connection**

- **FR-050**: A stroke that qualifies as an arrowhead at an end of a connection that was converted earlier MUST join that connection at the next conversion. What qualifies as an arrowhead, and how near to a line end it must be, are the same as for an arrowhead drawn as its own stroke together with its line in the first version.
- **FR-051**: The connection's direction after the change MUST be the one it would have had if all of its arrowheads had been drawn with the line (001 FR-012): an undirected connection becomes directed toward the end with the new arrowhead; a directed connection that gains an arrowhead at its other end becomes bidirectional; an arrowhead at an end that already has one leaves the direction unchanged.
- **FR-052**: The connection MUST keep its identifier, its label and its position among the connections in the Mermaid output. Only its direction, the order of its two nodes when the direction requires it, and its strokes may change.
- **FR-053**: The arrowhead's strokes MUST become linked to the connection, MUST no longer be shown as ink, and MUST remain stored.
- **FR-054**: The change MUST be part of the conversion that made it and MUST be undone with it as one step. Undoing MUST restore the connection exactly as it was before (direction, nodes, strokes), MUST show the arrowhead's strokes again exactly as drawn, and MUST hold those strokes back from later conversions (001 FR-034). Redo MUST restore exactly the changed state without running recognition again (001 FR-032).
- **FR-055**: A conversion whose only effect is to add arrowhead strokes to an existing connection MUST count as a conversion: it creates one undo step, updates the Mermaid text and the preview, and marks the drawing as having unsaved changes.
- **FR-056**: An arrowhead MUST NOT change a connection unless it fits one specific end of that connection confidently; otherwise its strokes stay as ink (001 FR-014).

**Hexagons and other polygons**

- **FR-057**: A closed outline with six straight sides and six outward corners MUST be recognized as a hexagon node, whichever way it is turned (points to the left and right, at the top and bottom, or anywhere between), and whether it was drawn with one stroke or several (001 FR-011).
- **FR-058**: A hexagon node MUST appear in the Mermaid output as Mermaid's hexagon node, with its label quoted and escaped as for every other node, and the output MUST remain valid Mermaid (001 FR-020).
- **FR-059**: On the canvas a hexagon node MUST be shown as a tidy hexagon in the place and at the size of the drawing (001 FR-016), with its points to the left and right, as Mermaid draws it.
- **FR-060**: A hexagon node MUST support everything other nodes support: connections, labels, undo and redo, saving and reopening.
- **FR-061**: A closed outline made of straight sides MUST NOT become a circle. An outline with five or more straight sides that is not a hexagon (FR-057), in particular one with five, seven or eight sides, MUST NOT be converted and stays as ink. A triangle and a star stay as ink, as in the first version. An outline with four straight sides that is neither a rectangle nor a diamond is treated as in the first version, except that where the first version would have made it a circle it stays as ink.
- **FR-062**: Circles, ellipses, rectangles, rounded rectangles and diamonds that the first version recognizes MUST still be recognized as the same shapes.

**Strokes drawn over each other**

- **FR-063**: A shape MUST be recognized when the strokes that form its outline are present, regardless of other strokes that go over part of that outline again, regardless of the order in which they were drawn, and regardless of whether an earlier conversion considered some of them and found nothing.
- **FR-064**: A stroke that, along its whole length, runs along the outline of a shape recognized in the same conversion MUST become one of that node's strokes: linked to the node, no longer shown as ink, and returned to the sketch with the others when the conversion is undone.
- **FR-065**: A stroke that leaves the outline (it crosses the inside of the shape or leads away from it) MUST NOT be absorbed into the node.
- **FR-066**: Absorbing a stroke MUST NOT change which shape is recognized, nor the node's place and size.

**Shapes drawn at an angle**

- **FR-067**: A shape that is clearly longer than it is wide MUST be recognized at any angle, with the same result it would have had drawn upright. This applies to every node shape.
- **FR-068**: A near-square rectangle, rounded rectangle, diamond or circle MUST be treated as in the first version: recognized when it is within about 15 degrees of upright, and a square turned onto its corner is a diamond. (A hexagon has no such limit, FR-057: no other shape can be mistaken for a turned hexagon.)
- **FR-069**: The tidy node of a shape recognized at an angle MUST be upright, with the shape's own length and width, centered where the drawing was centered, and lying along whichever of horizontal and vertical is nearer to the direction it was drawn in (horizontal when they are equally near).
- **FR-070**: A line drawn in the same conversion as a shape at an angle MUST be able to attach to that shape where its outline was drawn.

**Compatibility and quality**

- **FR-071**: A result saved by the first version MUST open with exactly the content it was saved with, including its undo and redo behavior (001 FR-040).
- **FR-072**: The saved-result format MUST record hexagon nodes and changes made by late arrowheads, its documentation MUST describe them, and its version MUST change. A version of the app that does not know the new version MUST be able to tell from the version number that it cannot open the file (001 FR-041).
- **FR-073**: Every new behavior in this specification MUST be represented in the labelled reference set by sketches with their expected diagrams, including sketches that must not convert.
- **FR-074**: Every sketch of the reference set that converts to its expected diagram before this feature MUST still do so. The one exception is the two sketches of the existing late-arrowhead scene (`late-arrowhead-1` and `late-arrowhead-2`), whose expected diagram changes because FR-050 changes what is correct; they MUST convert to the new expected diagram.
- **FR-075**: Recognition MUST remain deterministic and on the user's device (001 FR-009), and all strokes MUST remain stored whatever happens to them (001 FR-002, FR-014).

### Key Entities *(include if feature involves data)*

- **Node**: as in the first specification, with one more shape: hexagon.
- **Connection**: as in the first specification. Its direction, the order of its two nodes and its strokes can now change after it was converted, through a late arrowhead; its identifier and label cannot change that way.
- **Conversion**: the record of one automatic conversion. Besides the strokes converted and the nodes and connections created, it now also records each existing connection that it changed, with what the connection was before and after, so that undo and redo are exact.
- **Stroke**: unchanged. A stroke absorbed into a node and a late arrowhead's stroke are linked to their element like any other converted stroke.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-009**: Every sketch in the labelled reference set that converted to its expected diagram before this feature still does (FR-074), and the share of exact matches over the whole enlarged set is at least 95%.
- **SC-010**: The reference set gains at least 30 labelled sketches for this feature, with at least six for each of the four behaviors, and at least 90% of the new sketches convert to exactly their expected diagram.
- **SC-011**: No sketch in the reference set of a pentagon, heptagon, octagon, triangle or star produces a node of any kind.
- **SC-012**: In 100% of tested cases, undoing a conversion that changed a connection restores a result identical to the one before that conversion, and redoing restores a result identical to the one before the undo (extends 001 SC-004).
- **SC-013**: 100% of the first version's saved results used in tests open with identical content. The tested set is written by the first version itself and holds its documented example and at least 20 results drawn from the reference set, covering every shape, every connection direction, labels, strokes held back after an undo, and undo and redo history.
- **SC-014**: The time limits of the first specification still hold with this feature in place: for drawings of up to 500 strokes and 100 converted elements the converted result is visible no later than 0.3 seconds after the pause has elapsed (001 SC-006), and ink appears within 50 milliseconds (001 SC-007).
- **SC-015**: A user who draws a line, waits for it to convert, and then adds an arrowhead obtains a directed link without undoing or redrawing anything.

## Assumptions

- **Decisions already made**: the four behaviors and how each should work were chosen by the project owner on 2026-12-08 from stated alternatives. In particular: a late arrowhead may change a link that already has an arrow (directed to bidirectional); a retraced stroke is absorbed and not left as ink; the hexagon is added as a node shape and other polygons are refused; and rotation is relaxed for long shapes only.
- **Removing content**: there is still no eraser and no way to delete a single element (001 Assumptions). This is why absorbed strokes and late arrowheads are folded into their element instead of being left as ink on top of it.
- **"Clearly longer than wide"**: the rule begins at about one and a half times as long as wide, and FR-067 is judged on shapes at least twice as long as wide, which is what the reference sketches for it use. "Near-square" means the two sides are about equal. A shape between the two (around one and a half times) falls under the edge case "Shape that is neither clearly long nor near-square": it converts when the app is confident and stays as ink otherwise. The exact ratios, like the other recognition tolerances, are fixed values defined in the implementation plan and tuned against the reference set (001 Assumptions, Tolerances).
- **"Runs along the outline"**: a stroke stays within the same small distance of the outline that is tolerated when joining the ends of strokes into a shape. The exact value is defined in the implementation plan.
- **Hexagon proportions**: any six-sided outline whose corners all point outward counts, regular or stretched. The tidy hexagon has points to the left and right because that is the only hexagon Mermaid draws.
- **Other Mermaid node shapes** (parallelogram, trapezoid, stadium, cylinder, double circle, subroutine and so on) are out of scope.
- **Changing an element after conversion** is limited to arrowheads joining a connection. Changing a node's shape, absorbing strokes into a node that is already converted, re-attaching a connection and removing an arrowhead are out of scope.
- **Older versions of the app**: a result saved with this feature is not expected to open in the first version. The first version refuses it with its existing message about an unsupported version.
- **Reference set**: the new sketches are produced the same way as the existing ones, by the seeded generator that imitates hand drawing, and can be supplemented by sketches saved from the running app (001 Assumptions).
- **Performance budgets**: the numeric budgets behind SC-014 are the ones in the first feature's plan and are carried into this feature's plan unchanged.
