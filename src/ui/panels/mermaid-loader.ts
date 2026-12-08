import type { RenderDiagram } from './preview';

type Mermaid = (typeof import('mermaid'))['default'];

let loading: Promise<Mermaid> | null = null;
let renders = 0;

/**
 * Loads Mermaid's library. It is large, so it lives in a chunk of its own that is fetched
 * once, in the background (research R8, Preview loading). Nothing is sent anywhere: the
 * chunk comes from the app's own files, and diagrams are drawn on the device (FR-049).
 */
export function loadMermaid(): Promise<Mermaid> {
  loading ??= import('mermaid').then(configure, (error: unknown) => {
    // Not kept, so that the next preview tries to fetch it again.
    loading = null;
    throw error;
  });
  return loading;
}

function configure({ default: mermaid }: { default: Mermaid }): Mermaid {
  mermaid.initialize({
    startOnLoad: false,
    // Labels are text, never markup or scripts.
    securityLevel: 'strict',
    theme: 'neutral',
    // Mermaid's default layout, ELK, is left out of the build for its license (see
    // vite.config.ts); dagre is the layout that ships.
    layout: 'dagre',
    // A failed render must not leave an error picture in the page.
    suppressErrorRendering: true,
  });
  return mermaid;
}

/** Draws Mermaid text as SVG markup with Mermaid's own renderer. */
export const renderWithMermaid: RenderDiagram = async (text) => {
  const mermaid = await loadMermaid();
  renders += 1;
  const { svg } = await mermaid.render(`mermaid-preview-${renders}`, text);
  return svg;
};

/**
 * Draws a small diagram and throws it away. Mermaid fetches the parts that draw flowcharts
 * the first time one is drawn; doing that early means the first real preview is quick and
 * that the app keeps working if the network goes away after the page has loaded (FR-049).
 */
export async function warmUpMermaid(): Promise<void> {
  await renderWithMermaid(['flowchart TD', '    n1["Node 1"] --> n2["Node 2"]'].join('\n'));
}
