# drawing-mermaid

Turn hand- or mouse-drawn diagrams into [Mermaid](https://mermaid.js.org/) diagrams, live, as you draw.

You sketch boxes, arrows and labels; the tool recognizes what you drew and keeps an equivalent Mermaid definition up to date beside it. The sketch is the input, and clean, versionable, text-based Mermaid is the output.

**Try it: <https://peterelmwood.github.io/drawing-mermaid/>**

> **Status: first version built.** The baseline converter described in [`specs/001-sketch-to-mermaid`](specs/001-sketch-to-mermaid/spec.md) is implemented: draw a flowchart, pause, and get Mermaid text and a preview. It runs entirely in the browser; nothing you draw leaves your device.

## What it does

| You draw                                                      | You get                                      |
| ------------------------------------------------------------- | -------------------------------------------- |
| A closed shape: rectangle, rounded rectangle, diamond, circle | A flowchart node of that shape               |
| A line between two shapes                                     | A link between those nodes                   |
| A line with an arrowhead at one end, or at both               | A directed, or two-way, link                 |
| Anything the app is not sure about                            | Nothing: it stays as ink, and is not guessed |

For example, a box, a diamond below it and an arrow from one to the other become:

```mermaid
flowchart TD
    n1["Node 1"]
    n2{"Node 2"}
    n1 --> n2
```

- **Conversion is automatic.** It happens when you stop drawing for a moment (1.5 seconds by default; you can set 0.5 to 10), never in the middle of a stroke.
- **It is always reversible.** Undo turns a conversion back into exactly the strokes you drew, and those strokes are then left alone.
- **Labels are typed.** Double-click a node or a link and type its text. Handwriting is not recognized.
- **Results can be saved and reopened.** A saved file keeps every stroke, the Mermaid text, which strokes became which element, and the undo history. The format is described in [docs/file-format.md](docs/file-format.md).
- **Mermaid text can be copied** with one button, and is always text that Mermaid accepts.

Known limits of this version: flowcharts only; shapes should be roughly upright; a closed outline that is none of the four shapes (a hexagon, say) is read as the nearest of them, usually a circle; an arrowhead added after its line was converted is not picked up.

## Run it

Requires [Node.js](https://nodejs.org/) 24 or later.

```powershell
npm install
```

```powershell
npm run dev
```

Open the address that is printed. `npm run build` produces a static site in `dist/` that can be served from any folder, and `npm run preview` serves that build locally.

## Deployment

Each push to `main` deploys the app to GitHub Pages at <https://peterelmwood.github.io/drawing-mermaid/>. The workflow [.github/workflows/pages.yml](.github/workflows/pages.yml) builds the app with the environment variable `BASE_PATH` set to the path of the Pages site (`/drawing-mermaid`), which [vite.config.ts](vite.config.ts) uses as the base path, and then publishes `dist/`. The workflow can also be started by hand from the Actions tab. It needs GitHub Pages to be switched on for the repository: Settings → Pages → Source: GitHub Actions.

To preview the deployed form of the build locally:

```powershell
$env:BASE_PATH = '/drawing-mermaid'; npm run build; npm run preview
```

Then open `http://localhost:4173/drawing-mermaid/`. The variable stays set in that terminal: remove it (`Remove-Item Env:BASE_PATH`) before you run the end-to-end tests there. Without `BASE_PATH`, the build uses relative paths and is served at `/`.

## Quality gates

Every gate is one command, and CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs all of them.

| Command             | Checks                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------- |
| `npm run lint`      | ESLint and Prettier, with zero warnings                                                 |
| `npm run typecheck` | TypeScript in strict mode                                                               |
| `npm test`          | Unit and property-based tests                                                           |
| `npm run mutation`  | Mutation testing of `src/core`; the score must be at least 80                           |
| `npm run accuracy`  | Recognition on the labelled sketch corpus: at least 90% exact, never below the baseline |
| `npm run perf`      | The conversion pass stays within its time budget                                        |
| `npm run licenses`  | Every dependency shipped with the app has an MIT-compatible license (run after a build) |
| `npm run e2e`       | End-to-end flows in Chromium, Firefox and WebKit, and in-browser time budgets           |

`npm run check` runs the first four. The end-to-end tests need Playwright's browsers once: `npx playwright install`.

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
tests/
  unit/ property/   Vitest and fast-check
  corpus/           Labelled sketches and the accuracy gate
  perf/             Conversion time budget
  e2e/              Playwright
scripts/            Corpus generator, baseline update, license check
docs/               The saved-file format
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
