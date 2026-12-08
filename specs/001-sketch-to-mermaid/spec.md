# Feature Specification: Baseline Sketch-to-Mermaid Converter

**Feature Branch**: `001-sketch-to-mermaid`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "Baseline sketch-to-Mermaid converter (first version of drawing-mermaid). A browser web app where the user draws a diagram on an in-app canvas with mouse, touch or stylus, and the app automatically converts the sketch into a Mermaid flowchart. Scope: drawing with every stroke stored; automatic conversion after a configurable pause; on-device deterministic geometry-rule recognition of node shapes and edges; live Mermaid text and rendered preview with copy; typed labels; undo and redo including undoing a conversion back to the hand-drawn sketch; save and reopen results that store every stroke, the Mermaid output, and which strokes became which Mermaid elements. Out of scope: image import, handwriting recognition, AI recognition, non-flowchart diagrams, and editing Mermaid text to redraw the sketch."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Draw a diagram and get Mermaid automatically (Priority: P1)

A person opens the app and sketches a flowchart on the canvas: a few closed shapes and arrows between them. Whenever they stop drawing for a moment, the app recognizes what they drew, replaces the rough strokes with tidy shapes in the same place, and shows the equivalent Mermaid flowchart as text and as a rendered preview. They copy the Mermaid text and paste it wherever they need it.

**Why this priority**: This is the product. Without it nothing else has value; with it alone the tool is already useful.

**Independent Test**: Open the app with default settings, draw two shapes and an arrow between them, stop drawing, and confirm that a correct Mermaid flowchart appears and can be copied.

**Acceptance Scenarios**:

1. **Given** an empty canvas, **When** the user draws a closed rectangle and stops drawing for the pause duration, **Then** the strokes are replaced by a tidy rectangle in the same place and the Mermaid output contains exactly one rectangular node.
2. **Given** two converted nodes, **When** the user draws a line from one to the other with an arrowhead at the far end and pauses, **Then** the Mermaid output contains one directed link from the first node to the second.
3. **Given** two converted nodes, **When** the user draws a plain line between them with no arrowhead and pauses, **Then** the Mermaid output contains one undirected link between them.
4. **Given** the user is in the middle of drawing a stroke, **When** the pause duration passes without the pointer being lifted, **Then** no conversion happens and the stroke is not altered.
5. **Given** the user has drawn three sides of a rectangle and paused, **When** they draw the fourth side and pause again, **Then** all four strokes are recognized together as one rectangular node.
6. **Given** the user has drawn a scribble that is not a recognizable shape or connection, **When** the pause elapses, **Then** the scribble stays on the canvas unchanged and nothing is added to the Mermaid output for it.
7. **Given** a diagram with at least one node, **When** the user chooses to copy the Mermaid text, **Then** the full Mermaid text is placed on the clipboard and the app confirms the copy.
8. **Given** each of the supported shapes (rectangle, rounded rectangle, diamond, circle), **When** the user draws it and pauses, **Then** the Mermaid output contains a node of the matching shape.

---

### User Story 2 - Undo a conversion back to the sketch, and redo (Priority: P2)

The app converted something the person did not want converted, or converted it wrongly. They undo, and the tidy shape turns back into exactly the strokes they drew. If they undo too far, they redo and get back exactly what they had.

**Why this priority**: Conversion happens without being asked for. It is only trustworthy if a wrong guess costs one undo and nothing else.

**Independent Test**: Draw a shape, let it convert, undo, and confirm the original strokes are back exactly as drawn and the node is gone from the Mermaid output; then redo and confirm the node is back exactly as it was.

**Acceptance Scenarios**:

1. **Given** a conversion has just happened, **When** the user undoes, **Then** every stroke of that conversion is shown again exactly as drawn, and the elements it created are removed from the canvas and from the Mermaid output.
2. **Given** a conversion was just undone, **When** the user redoes, **Then** the same elements return with the same identifiers, shapes, positions and labels, and the Mermaid output is identical to what it was before the undo.
3. **Given** one automatic conversion created several elements at once, **When** the user undoes once, **Then** all of those elements revert together.
4. **Given** the user undid a conversion and keeps drawing, **When** later pauses trigger conversions, **Then** the strokes that were returned to the sketch stay as sketch and are not converted again.
5. **Given** the user has drawn a stroke that has not been converted, **When** they undo, **Then** that stroke is removed; **When** they redo, **Then** it returns exactly as drawn.
6. **Given** the user has undone one or more changes, **When** they make a new change, **Then** the undone changes can no longer be redone.
7. **Given** nothing has been done yet, **When** the user looks at the undo and redo controls, **Then** both are shown as unavailable.

---

### User Story 3 - Name nodes and connections by typing (Priority: P3)

Converted nodes start with placeholder names. The person double-clicks a node or a connection on the canvas, types the label they want, and the Mermaid output updates with it.

**Why this priority**: A diagram of "Node 1" and "Node 2" has the right structure but is not yet the user's diagram. Typed labels make the output usable as-is.

**Independent Test**: Convert two shapes and an arrow, double-click each and type a label, and confirm the canvas and the Mermaid output show the typed labels.

**Acceptance Scenarios**:

1. **Given** a newly converted node, **When** the user looks at it, **Then** it shows a placeholder name that is unique within the drawing.
2. **Given** a converted node, **When** the user double-clicks it, types a label and confirms, **Then** the node shows the label on the canvas and the Mermaid output uses it.
3. **Given** a converted connection, **When** the user double-clicks it, types a label and confirms, **Then** the Mermaid output shows the label on that link.
4. **Given** the user is typing a label, **When** they cancel, **Then** the previous label is kept.
5. **Given** a label containing quotes, brackets or other punctuation, **When** it is confirmed, **Then** the Mermaid output is still valid and displays the label as typed.
6. **Given** a label was just changed, **When** the user undoes, **Then** the previous label returns.

---

### User Story 4 - Save a result and reopen it later (Priority: P4)

The person saves their work to a file. Later, or on another device, they open that file and continue: the sketch, the converted diagram and the Mermaid output are all back, and they can still undo conversions back to the original strokes.

**Why this priority**: Work that cannot be kept is a demo. Saving the strokes and what they became also preserves the evidence needed to correct or improve recognition later.

**Independent Test**: Build a diagram, save it, start a new drawing, reopen the file, and confirm everything matches what was saved, including the ability to undo a conversion.

**Acceptance Scenarios**:

1. **Given** a drawing with converted and unconverted strokes, **When** the user saves, **Then** a file is produced that contains every stroke, the Mermaid output, and which strokes were converted into which Mermaid elements.
2. **Given** a saved file, **When** the user opens it, **Then** the canvas, the diagram, the labels and the Mermaid output match what was saved.
3. **Given** a reopened result, **When** the user undoes, **Then** undo behaves exactly as it would have at the moment of saving, including returning a conversion to its strokes.
4. **Given** a drawing with unsaved changes, **When** the user starts a new drawing, opens a file, or tries to leave the app, **Then** the app warns them and lets them cancel.
5. **Given** a file that is damaged, is not a drawing-mermaid result, or was made by a newer version that is not supported, **When** the user tries to open it, **Then** the app refuses with a plain-language explanation and the current drawing is untouched.

---

### User Story 5 - Choose how long the app waits before converting (Priority: P5)

Some people draw quickly and want conversion to feel instant; others pause to think mid-shape and want more time. The person changes the pause duration to suit them, and the app remembers it.

**Why this priority**: The default works for most people, so this is a refinement. It matters because a pause that is too short converts half-finished shapes and one that is too long feels sluggish.

**Independent Test**: Change the pause duration, draw a shape, and confirm conversion happens after the new duration; reload the app and confirm the setting was remembered.

**Acceptance Scenarios**:

1. **Given** the app has never been configured, **When** the user draws and pauses, **Then** conversion happens after the default pause duration.
2. **Given** the user sets the pause duration to a new value, **When** they draw and pause, **Then** conversion happens after the new duration, without restarting the app.
3. **Given** the user changed the pause duration, **When** they close and reopen the app on the same device, **Then** the setting is still in effect.
4. **Given** the user enters a value outside the allowed range, **When** they try to apply it, **Then** the app explains the allowed range and keeps the previous value.

---

### Edge Cases

- **Line that connects nothing**: a line with one or both ends not on a node stays in the sketch. If the user later draws a shape at the loose end, the line is considered again at the next conversion and can become a connection.
- **Line from a node back to itself**: not converted in this version; it stays in the sketch.
- **Shape drawn around other shapes**: a closed shape that encloses other nodes or shapes is not converted, because it would misrepresent a grouping as a node. It stays in the sketch.
- **Shape that is nearly closed**: a small gap between the start and end of an outline is tolerated; a large gap means the shape is not recognized and stays in the sketch.
- **Ambiguous shape**: when the rules cannot decide confidently between shapes, the strokes are not converted rather than guessed.
- **Tap or click without movement**: does not create a stroke.
- **Second finger or pointer during a stroke**: ignored until the stroke in progress ends.
- **Undo or redo during the pause**: cancels the pending conversion; conversion is only ever triggered by a pause after drawing.
- **Pause elapses with nothing recognizable**: nothing changes and no undo step is created.
- **Empty diagram**: before anything is converted, the Mermaid area shows guidance instead of an empty or invalid diagram, and copying is unavailable.
- **Emptying a node label**: the placeholder name returns. Emptying a connection label removes the label.
- **Several connections between the same two nodes**: each drawn line becomes its own link.
- **Large drawings**: the app stays responsive up to the size stated in the success criteria.
- **Window resized**: no stroke or element is discarded when the visible area changes size.
- **Clipboard unavailable**: the app says the copy failed and that the text can be selected and copied manually.
- **Arrowhead added after its line was converted**: the connection keeps the direction it had when it was converted, and the late arrowhead stays in the sketch.
- **Stroke begun while the preview is being redrawn**: every point of the stroke is still recorded; only its display can lag until the preview has finished redrawing.

## Requirements *(mandatory)*

### Functional Requirements

**Drawing**

- **FR-001**: Users MUST be able to draw freehand strokes on a canvas with a mouse, a finger, or a stylus.
- **FR-002**: The system MUST record every stroke as the ordered sequence of points the user drew, and MUST keep strokes in the order they were drawn.
- **FR-003**: Ink MUST appear under the pointer as the user draws. Recognition and conversion MUST NOT delay or interrupt drawing.
- **FR-004**: A press and release without meaningful movement MUST NOT create a stroke.
- **FR-005**: Only one pointer MUST draw at a time; other pointers MUST be ignored while a stroke is in progress.

**Automatic conversion**

- **FR-006**: The system MUST start a conversion automatically when the configured pause duration has passed since the last stroke ended and no new stroke has begun.
- **FR-007**: The system MUST NOT convert while a stroke is in progress. Beginning a new stroke before the pause has elapsed MUST restart the wait.
- **FR-008**: Each conversion MUST consider all strokes that are eligible and not yet converted, not only the most recent ones, so that a shape drawn across several pauses can still be recognized.
- **FR-009**: Recognition MUST run entirely on the user's device and MUST be deterministic: the same strokes in the same drawing always produce the same result.
- **FR-010**: A closed outline MUST be recognized as a node of the matching shape: rectangle, rounded rectangle, diamond, or circle. An ellipse counts as a circle.
- **FR-011**: A shape MUST be recognizable whether it was drawn with one stroke or several.
- **FR-012**: A line whose two ends each touch or lie close to a different node MUST be recognized as a connection between those nodes. An arrowhead at one end makes it directed toward that end; arrowheads at both ends make it bidirectional; no arrowhead makes it undirected.
- **FR-013**: A connection MUST be able to attach to nodes converted earlier as well as nodes recognized in the same conversion.
- **FR-014**: Strokes that are not confidently recognized MUST remain in the sketch unchanged. The system MUST NOT drop strokes and MUST NOT create any element that does not come from the user's strokes.
- **FR-015**: A closed shape that encloses other nodes or shapes, a line that does not join two different nodes, and a line from a node to itself MUST NOT be converted.
- **FR-016**: When strokes are converted, the canvas MUST show a tidy version of the recognized element in the same place and at the same size, in place of those strokes. The strokes themselves MUST remain stored.
- **FR-017**: A conversion that recognizes nothing MUST change nothing and MUST NOT create an undo step.
- **FR-018**: Every stroke MUST belong to at most one converted element, and every converted element MUST be linked to the one or more strokes it was converted from.

**Mermaid output**

- **FR-019**: The system MUST show the Mermaid flowchart text for the current diagram and a rendered preview of it. Both MUST update whenever the diagram changes, whether by conversion, label edit, undo, redo, or opening a file. The text MUST update immediately. The rendered preview MAY follow shortly after, and the system MUST NOT begin redrawing the preview while a stroke is in progress.
- **FR-020**: The Mermaid output MUST always be valid Mermaid. It MUST contain exactly one node for each converted node, with the matching shape, and exactly one link for each converted connection, with the matching direction, and nothing else.
- **FR-021**: The overall direction of the flowchart MUST follow the dominant direction of the drawn connections, top-to-bottom or left-to-right, and MUST be top-to-bottom when there are no connections.
- **FR-022**: The Mermaid text MUST be stable: element identifiers are assigned when an element is converted and never change, and the same diagram always produces the same text.
- **FR-023**: Users MUST be able to copy the Mermaid text to the clipboard with one action, and the system MUST confirm that the copy succeeded or explain that it failed.
- **FR-024**: While no element has been converted, the Mermaid area MUST show guidance on how to start instead of a diagram.

**Labels**

- **FR-025**: A newly converted node MUST receive a placeholder name that is unique within the drawing. A newly converted connection MUST have no label.
- **FR-026**: Users MUST be able to double-click or double-tap a converted node or connection to type its label, confirm the edit, or cancel it and keep the previous label.
- **FR-027**: A label MUST accept any single-line text up to 100 characters. Whatever characters it contains, the Mermaid output MUST remain valid and MUST display the label as typed.
- **FR-028**: Clearing a node's label MUST restore its placeholder name. Clearing a connection's label MUST remove the label.

**Undo and redo**

- **FR-029**: Users MUST be able to undo the most recent change and to redo a change that was undone. Changes are: adding a stroke, an automatic conversion, and a label edit.
- **FR-030**: Undoing a conversion MUST restore the sketch exactly as it was before that conversion: the same strokes, with the same points, in the same order, shown as drawn; and the elements the conversion created MUST be removed.
- **FR-031**: One automatic conversion MUST be one undo step, however many elements it created.
- **FR-032**: Redo MUST restore exactly the state that was undone, including identifiers, shapes, positions and labels, without running recognition again.
- **FR-033**: Making a new change after an undo MUST discard the changes that could have been redone.
- **FR-034**: Strokes returned to the sketch by undoing a conversion MUST stay as sketch and MUST NOT be converted automatically again.
- **FR-035**: Undo and redo MUST NOT trigger a conversion, and MUST cancel a conversion that is waiting for the pause to elapse.
- **FR-036**: The system MUST show when there is nothing to undo or nothing to redo.

**Save and reopen**

- **FR-037**: Users MUST be able to save the current result to a file on their device.
- **FR-038**: A saved result MUST contain every stroke of the drawing, the Mermaid output, which strokes were converted into which Mermaid elements, all labels, and the undo and redo history.
- **FR-039**: The saved-result format MUST be documented and MUST carry a format version.
- **FR-040**: Users MUST be able to open a saved result. The reopened result MUST be equivalent to what was saved: the same strokes, elements, stroke-to-element links, labels and Mermaid output, and the same undo and redo behavior.
- **FR-041**: The system MUST refuse to open a file that is damaged, is not a saved result, is internally inconsistent, or has an unsupported format version. It MUST explain why in plain language and MUST leave the current drawing untouched.
- **FR-042**: The system MUST show whether the current drawing has unsaved changes, and MUST ask for confirmation before those changes would be lost by starting a new drawing, opening a file, or leaving the app.
- **FR-043**: Users MUST be able to start a new, empty drawing.

**Settings**

- **FR-044**: Users MUST be able to set the pause duration to any value from 0.5 to 10 seconds, in steps of 0.1 second. The default MUST be 1.5 seconds, and the app MUST work without the user changing it.
- **FR-045**: A change to the pause duration MUST take effect immediately and MUST be remembered on that device across sessions. It is a personal preference and is not part of a saved result.
- **FR-046**: A value outside the allowed range MUST be rejected with an explanation of the range, and the previous value MUST be kept.

**General**

- **FR-047**: Undo, redo, save, open, new drawing, copy, and the pause-duration setting MUST all be operable from the keyboard. Undo, redo, save and open MUST respond to the shortcuts conventional on the user's platform.
- **FR-048**: Every error shown to the user MUST be in plain language and MUST say what the user can do next.
- **FR-049**: The app MUST do all of its work on the user's device. Drawings, results and settings MUST NOT be sent anywhere.

### Key Entities *(include if feature involves data)*

- **Result (drawing)**: one piece of work. It holds the strokes, the converted elements, the links between them, the Mermaid output, and the history. It is what gets saved and reopened.
- **Stroke**: one continuous mark from pointer down to pointer up: an ordered sequence of points with their timing. It is either part of the sketch or linked to the element it was converted into, and it records whether it was returned to the sketch by an undo and is therefore held back from conversion.
- **Node**: a converted flowchart node. It has a permanent identifier, a shape (rectangle, rounded rectangle, diamond, circle), a place and size on the canvas, a label, and the strokes it came from.
- **Connection**: a converted link between two different nodes. It has a permanent identifier, the two nodes it joins, a direction (directed, bidirectional, undirected), an optional label, and the strokes it came from.
- **Conversion**: the record of one automatic conversion: which strokes were converted and which nodes and connections they became. It is the unit that undo reverses.
- **History**: the ordered list of changes that can be undone and the changes that can be redone.
- **Pause duration**: the user's preference for how long to wait after drawing before converting. It belongs to the device, not to a result.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A first-time user, with default settings and no instructions, can draw two shapes joined by an arrow and obtain the correct Mermaid text within one minute of opening the app.
- **SC-002**: At least 90% of the sketches in the project's labelled reference set convert to exactly the expected diagram, and 100% of the Mermaid outputs produced are valid.
- **SC-003**: No stroke is ever lost: across the reference set and across every tested sequence of drawing, conversion, undo, redo, save and reopen, every stroke the user drew and did not undo is still present.
- **SC-004**: In 100% of tested cases, undoing a conversion restores a sketch identical to the one before the conversion, and redoing restores a result identical to the one before the undo.
- **SC-005**: In 100% of tested cases, saving a result and reopening it yields an equivalent result, including its undo and redo behavior.
- **SC-006**: For drawings of up to 500 strokes and 100 converted elements, the converted result (the tidy elements on the canvas and the updated Mermaid text) is visible no later than 0.3 seconds after the pause duration has elapsed. The rendered preview is not part of this limit.
- **SC-007**: For drawings of up to 500 strokes and 100 converted elements, ink appears under the pointer within 50 milliseconds of the pointer moving, including immediately after recognition and conversion. The one exception is a stroke that begins while the rendered preview is being redrawn; see the preview limitation under Assumptions.
- **SC-008**: Every non-drawing command can be completed using the keyboard alone.

## Assumptions

- **Platform**: the app runs in current versions of the major desktop and tablet browsers. No installation, account or sign-in is involved, and one person works on one drawing at a time.
- **Canvas**: the canvas is the visible drawing area. Panning and zooming are out of scope for this version.
- **Removing content**: undo and starting a new drawing are the only ways to remove strokes or elements in this version. An eraser and deleting individual elements are out of scope.
- **Held strokes**: strokes returned to the sketch by undoing a conversion stay as sketch permanently (unless the undo is redone). A manual "convert these again" command is out of scope for this version.
- **Pause timing**: the pause is measured from the moment the pointer is lifted at the end of a stroke.
- **Shapes**: rectangle, rounded rectangle, diamond and circle are the supported node shapes. Ellipses are treated as circles. Other shapes stay in the sketch. Shapes are expected to be drawn roughly upright: a square turned onto its corner is a diamond.
- **Tolerances**: how close a line end must be to a node, how large a gap in an outline is tolerated, and how small a movement counts as a tap are fixed values defined in the implementation plan and tuned against the reference set.
- **Preview limitation**: the rendered preview is drawn by Mermaid's own renderer, which cannot run in the background. The app waits until the user is not drawing before redrawing it. If a stroke begins while a redraw is under way, that stroke's ink can appear late by up to the time the redraw takes; no stroke data is lost. This is a recorded exception to the constitution's performance principle and is approved or rejected with this specification.
- **Direction**: only top-to-bottom and left-to-right flow directions are produced.
- **Placeholder names**: placeholders are numbered in the order nodes are converted, for example "Node 1", "Node 2".
- **Saving**: saving produces a file the user keeps; there is no automatic saving and no cloud storage. The warning before losing unsaved changes is the protection against accidental loss.
- **Reference set**: a labelled set of sketches with their expected diagrams (called the corpus in the plan and tasks) is created and maintained as part of this feature, as the constitution's accuracy principle requires.
- **Out of scope**: importing photos or scans, handwriting recognition, AI-based recognition, diagram types other than flowcharts, grouping (subgraphs), and editing the Mermaid text to change the sketch. Conversion is one-way, from drawing to Mermaid.
