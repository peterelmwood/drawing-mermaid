# drawing-mermaid

Turn hand- or mouse-drawn diagrams into [Mermaid](https://mermaid.js.org/) diagrams, live, as you draw.

You sketch boxes, arrows and labels; the tool recognizes what you drew and keeps an equivalent Mermaid definition up to date beside it. The sketch is the input, and clean, versionable, text-based Mermaid is the output.

> **Status: project setup.** The repository is scaffolded for spec-driven development. There is no application code yet, and the tech stack has not been chosen. Both come out of the Spec Kit workflow described below.

## The idea

| You draw | You get |
| --- | --- |
| A closed shape (rectangle, diamond, circle, …) | A node of the matching Mermaid shape |
| A line or arrow between two shapes | An edge between those nodes |
| Writing inside a shape or beside a line | A node or edge label |

For example, a sketch of three boxes joined by arrows, with a decision diamond in the middle, becomes:

```mermaid
flowchart TD
    A[Start] --> B{Valid?}
    B -- yes --> C[Save]
    B -- no --> A
```

"Actively" means the conversion happens while you draw, not as a separate export step: each stroke updates the Mermaid output.

## Open questions

These are deliberately undecided and belong in the first specification:

- **Input sources**: an in-app canvas (mouse, touch, stylus) only, or also photos and scans of paper sketches?
- **Diagram types**: flowcharts first; which of sequence, state, class and ER diagrams follow?
- **Recognition approach**: geometric heuristics, a trained recognizer, a vision model, or a mix?
- **Platform**: browser app, desktop app, editor extension, or library?
- **Direction**: one-way (drawing to Mermaid) or round-trip (editing the Mermaid redraws the sketch)?

## Development workflow

This project uses [GitHub Spec Kit](https://github.com/github/spec-kit) for spec-driven development. Features start as a specification, become a plan, then tasks, then code.

The Spec Kit skills are installed for Claude Code in `.claude/skills`. Open the repository in Claude Code and run them in order:

| Step | Command | Purpose |
| --- | --- | --- |
| 1 | `/speckit-constitution` | Establish the project's governing principles |
| 2 | `/speckit-specify` | Describe what to build and why |
| 3 | `/speckit-clarify` *(optional)* | Resolve ambiguities before planning |
| 4 | `/speckit-plan` | Choose the tech stack and architecture |
| 5 | `/speckit-checklist` *(optional)* | Check the requirements for completeness and clarity |
| 6 | `/speckit-tasks` | Break the plan into actionable tasks |
| 7 | `/speckit-analyze` *(optional)* | Check spec, plan and tasks for consistency |
| 8 | `/speckit-implement` | Carry out the tasks |
| 9 | `/speckit-converge` | Assess the codebase and append remaining work as tasks |

The project's governing principles are ratified in [`.specify/memory/constitution.md`](.specify/memory/constitution.md); amend them only through `/speckit-constitution`. The next step is `/speckit-specify`.

## Repository layout

```text
.claude/skills/     Spec Kit skills for Claude Code (speckit-*)
.specify/
  memory/           Project constitution
  scripts/          PowerShell helper scripts used by the skills
  templates/        Spec, plan, tasks and checklist templates
  workflows/        Bundled Spec Kit workflow definition
specs/              Feature specifications (created by /speckit-specify)
```

## Prerequisites

- [Git](https://git-scm.com/)
- [Claude Code](https://claude.com/claude-code), to run the Spec Kit skills
- PowerShell 7+, for the Spec Kit helper scripts
- The [Specify CLI](https://github.com/github/spec-kit) (`specify`), only needed to upgrade or re-initialize Spec Kit. This repository was initialized with version 1.4.5:

  ```powershell
  specify init --here --integration claude --script ps
  ```

## License

[MIT](LICENSE)
