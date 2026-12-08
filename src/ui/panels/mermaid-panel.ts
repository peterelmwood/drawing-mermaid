import { GUIDANCE } from '../messages';

/**
 * Shows the Mermaid text of the current diagram, or guidance on how to start while nothing
 * has been converted (FR-019, FR-024). `data-empty` tells the two apart.
 */
export function showMermaidText(element: HTMLElement, text: string | null): void {
  element.dataset.empty = String(text === null);
  element.textContent = text ?? GUIDANCE;
}
