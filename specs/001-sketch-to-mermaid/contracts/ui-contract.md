# Contract: User Interface

**Date**: 2026-12-05 | **Covers**: FR-001 to FR-008, FR-016, FR-019, FR-023 to FR-026, FR-036, FR-042 to FR-048

This contract fixes what the interface offers and the hooks that end-to-end tests rely on. Visual styling is not part of the contract.

## Regions

| Region | Test id | Content |
| --- | --- | --- |
| Toolbar | `toolbar` | the commands below, the unsaved-changes indicator, the pause-duration control |
| Canvas | `canvas` | the drawing surface: ink for sketch strokes, tidy shapes for converted elements |
| Mermaid text | `mermaid-text` | the generated text, read-only and selectable; the guidance text when nothing is converted |
| Preview | `mermaid-preview` | the rendered diagram; empty when nothing is converted |
| Status | `status` | a polite live region for confirmations and errors |

On a wide window the canvas and the output (text above preview) sit side by side; on a narrow window the output is below the canvas.

## Data hooks

Attributes that say what the page holds, for end-to-end tests. They carry no styling.

| Element (test id) | Attribute | Value |
| --- | --- | --- |
| `canvas` | `data-sketch-strokes` | how many strokes are shown as ink (not converted) |
| `canvas` | `data-nodes`, `data-connections` | how many converted nodes and connections there are |
| `mermaid-text` | `data-empty` | `true` while the guidance is shown, `false` when it holds Mermaid text |
| `mermaid-preview` | `data-state` | `empty` (nothing converted), `pending` (a render is waiting or running), `ready`, or `error` |
| `mermaid-preview` | `data-render-ms` | how long the last render took, in whole milliseconds |
| `mermaid-preview` | `data-renderer` | `ready` once the preview's renderer has been fetched; from then on the page needs nothing more from the network |
| `status` | `data-kind` | the kind of the message shown (confirmation or error); absent when there is none |

## Commands

| Command | Control (test id) | Keyboard | Unavailable when |
| --- | --- | --- | --- |
| Undo | button `undo` | Ctrl+Z (Cmd+Z on macOS) | nothing to undo |
| Redo | button `redo` | Ctrl+Y or Ctrl+Shift+Z (Cmd+Shift+Z on macOS) | nothing to redo |
| New drawing | button `new` | focus and activate | never |
| Open | button `open` | Ctrl+O (Cmd+O) | never |
| Save | button `save` | Ctrl+S (Cmd+S) | never |
| Copy Mermaid | button `copy` | focus and activate | nothing converted |
| Pause duration | number input `pause-seconds` | focus and type | never |

- Every control is a native, focusable element with an accessible name, reachable with Tab (FR-047).
- Unavailable commands are disabled, which is how the interface shows that there is nothing to undo or redo (FR-036).
- Keyboard shortcuts do not fire while a label is being typed, except that Escape and Enter act on the label editor.

## Drawing

- Pressing on the canvas and moving draws a stroke; releasing ends it. Mouse, touch and pen are all accepted (FR-001).
- A press and release that moves less than 3 px in total creates no stroke (FR-004).
- While one pointer is drawing, other pointers are ignored (FR-005).
- The canvas does not scroll or zoom the page while drawing with touch.
- A stroke may start anywhere, including on top of a converted element.
- Resizing the window keeps every stroke and element, including the stroke being drawn.

## Conversion feedback

- When a conversion happens, the converted strokes disappear from the sketch layer and tidy elements appear in their place (FR-016), the Mermaid text updates at once, and the status region announces what was converted, for example "Converted 2 shapes and 1 connection".
- The preview updates shortly after the text, and only once the sketch has settled: no stroke is in progress and no conversion is waiting for the pause (plan, Complexity Tracking).

## Label editing

- Double-clicking or double-tapping a converted node or connection opens a single-line text field over it, holding the current label (empty for a placeholder or an unlabelled connection), with its text selected (FR-026).
- Enter confirms. Escape cancels. Clicking elsewhere confirms.
- Input is limited to 100 characters (FR-027).
- Confirming an unchanged label does nothing and creates no undo step.
- A double-click on empty canvas or on sketch ink does nothing.
- Test id of the field: `label-editor`.

## Pause duration

- The control shows seconds with one decimal place, from 0.5 to 10, default 1.5 (FR-044).
- A valid value applies immediately and is remembered on the device (FR-045).
- An invalid value is rejected: the status region explains the allowed range and the control returns to the previous value (FR-046).

## Files and unsaved changes

- Save downloads the result as `drawing.dmd.json` and clears the unsaved-changes indicator.
- Open shows the browser's file picker. A refused file leaves the current drawing untouched and shows the reason in the status region (FR-041).
- A file that finishes being read while a stroke is being drawn is opened when that stroke ends, so a stroke is never cut off.
- The unsaved-changes indicator (test id `unsaved`) is visible exactly when the session is dirty (FR-042).
- New and Open ask for confirmation when the session is dirty; cancelling keeps the current drawing. Leaving or reloading the page while dirty triggers the browser's own leave-page warning.

## Messages

Every message says what happened and, for an error, what the user can do next (FR-048).

| Situation | Message (meaning) |
| --- | --- |
| Copy succeeded | Mermaid text copied |
| Copy failed | Could not copy; select the text and copy it manually |
| File refused | the specific reason from the saved-result contract |
| Pause duration out of range | Enter a value from 0.5 to 10 seconds |
| Preview failed to render | The preview could not be drawn; the Mermaid text is still correct and can be copied |
