// Stands in for the `elkjs` package in the built app (see vite.config.ts).
//
// Mermaid can lay diagrams out with ELK, and bundles `elkjs` for it. This app never asks for
// that layout: it tells Mermaid to use its `dagre` layout (src/ui/panels/mermaid-loader.ts).
// `elkjs` is licensed under EPL-2.0 or GPL-3.0-or-later, which this MIT project does not ship
// (research R9), and it is 1.5 MB, so it is left out of the build and this takes its place.

export default class ELK {
  layout(): Promise<never> {
    return Promise.reject(new Error('The ELK layout is not included in drawing-mermaid.'));
  }
}
