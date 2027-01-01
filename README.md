# drawing-mermaid

Turn hand- or mouse-drawn diagrams into [Mermaid](https://mermaid.js.org/) diagrams, live, as you draw.

You sketch boxes, arrows and labels; the tool recognizes what you drew and keeps an equivalent Mermaid definition up to date beside it. The sketch is the input, and clean, versionable, text-based Mermaid is the output.

> **Status: second version built.** The baseline converter described in [`specs/001-sketch-to-mermaid`](specs/001-sketch-to-mermaid/spec.md) is implemented: draw a flowchart, pause, and get Mermaid text and a preview. [`specs/002-recognition-gaps`](specs/002-recognition-gaps/spec.md) closed four gaps in what it recognizes: arrowheads added later, sides drawn twice, hexagons, and long shapes drawn at an angle. It runs entirely in the browser; nothing you draw leaves your device.

## What it does

| You draw                                                               | You get                                                          |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| A closed shape: rectangle, rounded rectangle, diamond, circle, hexagon | A flowchart node of that shape                                   |
| A long shape at any angle                                              | The same node, upright (Mermaid has no rotated nodes)            |
| A side of a shape drawn twice                                          | The shape all the same, with the extra stroke as part of it      |
| A line between two shapes                                              | A link between those nodes                                       |
| A line with an arrowhead at one end, or at both                        | A directed, or two-way, link                                     |
| An arrowhead on a link that is already converted                       | That link gains the direction, as a step of its own that undoes  |
| A pentagon, an octagon, a triangle, a star                             | Nothing: these are no flowchart shapes, and are not made circles |
| Anything the app is not sure about                                     | Nothing: it stays as ink, and is not guessed                     |

For example, a box, a diamond below it, a hexagon below that, an arrow from the box to the diamond, and a plain line from the diamond to the hexagon that gets its arrowhead a moment later, become:

```mermaid
flowchart TD
    n1["Node 1"]
    n2{"Node 2"}
    n3{{"Node 3"}}
    n1 --> n2
    n2 --> n3
```

- **Conversion is automatic.** It happens when you stop drawing for a moment (1.5 seconds by default; you can set 0.5 to 10), never in the middle of a stroke.
- **It is always reversible.** Undo turns a conversion back into exactly the strokes you drew, and those strokes are then left alone.
- **Labels are typed.** Double-click a node or a link and type its text. Handwriting is not recognized.
- **Results can be saved and reopened.** A saved file keeps every stroke, the Mermaid text, which strokes became which element, and the undo history. The format is described in [docs/file-format.md](docs/file-format.md).
- **Mermaid text can be copied** with one button, and is always text that Mermaid accepts.

Known limits of this version: flowcharts only; a shape that is about as wide as it is high should be roughly upright (a square on its corner is a diamond), while a shape clearly longer than wide can be drawn at any angle; a very wobbly polygon can still be read as a circle; a line drawn to a slanted shape in the same pause is linked correctly, but on the canvas its tidy line keeps the end that was drawn, which may not meet the upright node.

## Use it online

The app is published at <https://peterelmwood.github.io/drawing-mermaid/>. Each push to `main` rebuilds and redeploys it through [`.github/workflows/pages.yml`](.github/workflows/pages.yml); the site is the same static build that `bun run build` produces.

## Install from npm

> Not published yet: the first release is still to be made (see [`docs/releasing.md`](docs/releasing.md)).

With [Node.js](https://nodejs.org/) 24 or later, this serves the app on your own computer and prints its address:

```powershell
npx @peterelmwood/drawing-mermaid
```

Add `--port <number>` to choose the port. The package contains the built app and nothing else to install.

## Run it locally

Requires [Node.js](https://nodejs.org/) 24 or later and [Bun](https://bun.sh/) 1.4 or later, which installs the packages and runs the scripts.

```powershell
bun install
```

```powershell
bun run dev
```

Open the address that is printed. `bun run build` produces a static site in `dist/` that can be served from any folder, and `bun run preview` serves that build locally.

## Quality gates

Every gate is one command, and CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs all of them.

| Command             | Checks                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------- |
| `bun run lint`      | ESLint and Prettier, with zero warnings                                                 |
| `bun run typecheck` | TypeScript in strict mode                                                               |
| `bun run test`      | Unit and property-based tests                                                           |
| `bun run mutation`  | Mutation testing of `src/core`; the score must be at least 80                           |
| `bun run accuracy`  | Recognition on the labelled sketch corpus: at least 90% exact, never below the baseline |
| `bun run perf`      | The conversion pass stays within its time budget                                        |
| `bun run licenses`  | Every dependency shipped with the app has an MIT-compatible license (run after a build) |
| `bun run e2e`       | End-to-end flows in Chromium, Firefox and WebKit, and in-browser time budgets           |

`bun run check` runs the first four. The end-to-end tests need Playwright's browsers once: `bunx playwright install`.

More detail, and manual scenarios to try, are in the [quickstart](specs/001-sketch-to-mermaid/quickstart.md).

## Development workflow

This project uses [GitHub Spec Kit](https://github.com/github/spec-kit) for spec-driven development. Features start as a specification, become a plan, then tasks, then code.

The Spec Kit skills are installed for Claude Code in `.claude/skills`. Open the repository in Claude Code and run them in order:

| Step | Command                           | Purpose                                                |
| ---- | --------------------------------- | ------------------------------------------------------ |
| 1    | `/speckit-constitution`           | Establish the project's governing principles           |
| 2    | `/speckit-specify`                | Describe what to build and why                         |
| 3    | `/speckit-clarify` _(optional)_   | Resolve ambiguities before planning                    |
| 4    | `/speckit-plan`                   | Choose the tech stack and architecture                 |
| 5    | `/speckit-checklist` _(optional)_ | Check the requirements for completeness and clarity    |
| 6    | `/speckit-tasks`                  | Break the plan into actionable tasks                   |
| 7    | `/speckit-analyze` _(optional)_   | Check spec, plan and tasks for consistency             |
| 8    | `/speckit-implement`              | Carry out the tasks                                    |
| 9    | `/speckit-converge`               | Assess the codebase and append remaining work as tasks |

The project's governing principles are ratified in [`.specify/memory/constitution.md`](.specify/memory/constitution.md); amend them only through `/speckit-constitution`. The first feature's specification, plan, contracts and tasks are in [`specs/001-sketch-to-mermaid`](specs/001-sketch-to-mermaid/).

## Repository layout

```text
index.html          The page: toolbar, canvas, Mermaid text, preview, status
src/
  core/             Pure TypeScript, no DOM: geometry, model and undo history,
                    recognition, Mermaid text, saved files, session
  ui/               Canvas drawing, pointer input, panels, files, clipboard
  cli/              The `drawing-mermaid` command of the npm package
tests/
  unit/ property/   Vitest and fast-check
  corpus/           Labelled sketches and the accuracy gate
  perf/             Conversion time budget
  e2e/              Playwright
scripts/            Corpus generator, baseline update, license check, npm packaging
docs/               The saved-file format, and how to release to npm
specs/              Feature specifications, plans and tasks (Spec Kit)
.specify/           Constitution, templates and helper scripts (Spec Kit)
.claude/skills/     Spec Kit skills for Claude Code (speckit-*)
```

## Prerequisites

- [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) 24 or later, to build and test the app

The rest is only needed for the Spec Kit workflow:

- [Claude Code](https://claude.com/claude-code), to run the Spec Kit skills
- PowerShell 7+, for the Spec Kit helper scripts
- The [Specify CLI](https://github.com/github/spec-kit) (`specify`), only needed to upgrade or re-initialize Spec Kit. This repository was initialized with version 1.4.5:

  ```powershell
  specify init --here --integration claude --script ps
  ```

## License

[MIT](LICENSE)
