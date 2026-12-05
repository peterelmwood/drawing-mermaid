# drawing-mermaid Constitution

## Core Principles

### I. Accurate Conversion

The Mermaid output MUST be a faithful representation of what the user drew.

- Every Mermaid element produced MUST correspond to strokes the user actually drew. Conversion
  MUST NOT invent nodes, edges, or labels.
- Conversion MUST NOT silently drop content. Strokes that are not converted MUST remain visible
  in the sketch.
- Every Mermaid definition the application emits MUST be syntactically valid and renderable by
  Mermaid.
- Recognition accuracy MUST be measured against a maintained corpus of labelled sketches. A
  change that lowers measured accuracy MUST NOT merge without a documented, approved
  justification.

Rationale: the product's value is that the diagram matches the drawing. A fast or pretty result
that misrepresents the sketch is a defect, not a feature.

### II. Strokes Are the Source of Truth

The user's original strokes are primary data and MUST never be destroyed by conversion.

- Every stroke of a drawing MUST be stored, including strokes that have been converted.
- Every conversion MUST record which set of strokes became which Mermaid elements. This
  mapping MUST be stored with the result.
- A saved result MUST contain the strokes, the Mermaid output, and the stroke-to-element
  mapping.
- Saving and reopening MUST round-trip without loss: a reopened result MUST be equivalent to
  the result that was saved, including its strokes and mappings.

Rationale: keeping strokes and provenance is what makes undo, re-conversion, auditing of
recognition errors, and future recognizer improvements possible.

### III. Automatic, and Always Reversible

Conversion happens without being asked for, so the user MUST always be able to take it back.

- Conversion MUST start automatically once the user has paused drawing for the configured
  duration. That duration MUST be configurable by the user.
- Automatic conversion MUST NOT interrupt or alter a stroke that is in progress.
- Every conversion MUST be undoable. Undoing a conversion MUST restore the hand-drawn sketch
  exactly as it was before that conversion.
- Every undone change MUST be redoable. Redo MUST restore exactly the state that was undone.
- Undo and redo MUST be lossless with respect to strokes, Mermaid output, and mappings.

Rationale: an automatic transformation is only trustworthy if a wrong guess costs the user one
undo and nothing else.

### IV. Responsive Performance

Drawing MUST feel immediate, and conversion MUST never get in the way of drawing.

- Recognition and conversion work MUST NOT block stroke input or stroke rendering.
- Every implementation plan MUST state numeric performance budgets for the work it covers, at
  minimum for stroke input latency and for conversion time, and MUST state how each budget is
  measured.
- Performance budgets MUST be verified by automated measurement. A change that exceeds a
  budget MUST NOT merge without a documented, approved justification.

Rationale: a drawing tool that lags is unusable regardless of how good its recognition is.
Budgets are set per plan because the right numbers depend on the platform, which the plan
chooses.

### V. User-Friendly by Default

The primary flow of drawing and getting Mermaid MUST work with no setup and no instructions.

- A new user MUST be able to draw and receive a Mermaid diagram without changing any setting.
  Every setting MUST have a working default.
- The application MUST NOT lose user work without warning. Closing or replacing a result with
  unsaved changes MUST prompt the user first.
- Errors shown to the user MUST be in plain language and MUST say what the user can do next.
- Non-drawing commands, including undo, redo, save, and open, MUST be operable from the
  keyboard.

Rationale: the tool competes with typing Mermaid by hand. It only wins if it is easier.

### VI. Proven by Unit and Mutation Tests (NON-NEGOTIABLE)

Code is not done until tests prove it works and mutation testing proves the tests are real.

- Every behavior change MUST ship with unit tests in the same change.
- Mutation testing MUST run against core logic: recognition, conversion, the data model,
  undo/redo history, and persistence.
- The mutation score for core logic MUST be at least 80%. Surviving mutants MUST be killed
  with a new or stronger test, or documented as equivalent mutants with the reason.
- A change that lowers the mutation score below the gate MUST NOT merge.
- Tests MUST be deterministic. A flaky test is a defect and MUST be fixed or removed, never
  retried into passing.
- Line or branch coverage alone MUST NOT be accepted as evidence of test quality.

Rationale: coverage shows that code ran, not that anything checked the result. Mutation testing
is the evidence that the tests would catch a real bug.

### VII. Well-Built Code

The codebase MUST stay easy to understand, change, and verify.

- Core logic (recognition, conversion, data model, history, persistence) MUST be separable
  from the user interface and testable without it.
- Every module MUST have a single clear responsibility and an explicit public interface.
- Formatting, linting, and static analysis MUST run automatically and pass with zero warnings
  before merge.
- Complexity MUST be justified. An abstraction, dependency, or configuration option MUST NOT
  be added until a current requirement needs it.
- Dead code, commented-out code, and unexplained suppressions of warnings MUST NOT merge.

Rationale: recognition logic is intricate by nature. Everything around it needs to be simple so
that the hard part stays tractable.

## Product Constraints

- **Output format**: the product's output is Mermaid. A feature that emits another diagram
  format is out of scope unless this constitution is amended.
- **Saved-result format**: the format MUST be documented and MUST carry a format version.
  When the format changes, the application MUST either open older files correctly or refuse
  them with a clear message. It MUST NOT silently misread or corrupt them.
- **Technology choices**: this constitution does not mandate a platform, language, or
  framework. Each implementation plan chooses them and MUST show that the choice satisfies
  Principles I through VII.
- **Dependencies**: a third-party dependency MUST have a license compatible with this
  project's MIT license.

## Development Workflow and Quality Gates

- Work follows the Spec Kit flow: specify, plan, tasks, implement. Feature code MUST NOT be
  written without a specification and a plan.
- Every plan MUST include a Constitution Check that addresses each principle. A violation MUST
  be either removed or recorded with its justification and the simpler alternative that was
  rejected.
- The following gates MUST pass before a change merges:
  1. Formatting, linting, and static analysis with zero warnings (Principle VII).
  2. All unit tests (Principle VI).
  3. Mutation score at or above the gate for core logic (Principle VI).
  4. Accuracy corpus with no unapproved regression (Principle I).
  5. Performance budgets with no unapproved regression (Principle IV).
- Gates MUST be enforced by automation, not by reviewer memory.
- A failing gate MUST be fixed at its cause. Disabling, skipping, or weakening a gate requires
  an amendment to this constitution.

## Governance

- This constitution supersedes other project practices. Where a guide, template, or habit
  conflicts with it, the constitution wins.
- **Amendments**: a change to this document MUST be made through `/speckit-constitution`,
  MUST state what changed and why, and MUST be approved by the project owner before it is
  committed. An amendment that invalidates existing specs, plans, or code MUST include a
  migration plan.
- **Versioning**: this document uses semantic versioning.
  - MAJOR: a principle is removed or redefined in a backward-incompatible way.
  - MINOR: a principle or section is added, or guidance is materially expanded.
  - PATCH: clarifications and wording fixes that do not change meaning.
- **Compliance review**: every plan is checked against this constitution before
  implementation, and every change is checked against it before merge. A reviewer MUST reject
  a change that violates a principle without a recorded justification.
- **Runtime guidance**: `README.md` describes the day-to-day development workflow. It MUST
  stay consistent with this constitution.

**Version**: 1.0.0 | **Ratified**: 2026-12-03 | **Last Amended**: 2026-12-03
