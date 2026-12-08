// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { GUIDANCE } from '../../../src/ui/messages';
import { showMermaidText } from '../../../src/ui/panels/mermaid-panel';
import { byTestId } from '../../../src/ui/panels/toolbar';
import { loadPage } from '../../support/page';

const TEXT = 'flowchart TD\n    n1["Start"] --> n2{"Done?"}';

describe('showMermaidText', () => {
  let panel: HTMLElement;

  beforeEach(() => {
    panel = byTestId(loadPage(), 'mermaid-text');
  });

  it('shows the text and marks the panel as not empty', () => {
    showMermaidText(panel, TEXT);
    expect(panel.textContent).toBe(TEXT);
    expect(panel.getAttribute('data-empty')).toBe('false');
  });

  it('shows the text as text, never as markup', () => {
    showMermaidText(panel, 'flowchart TD\n    n1["<b>bold</b>"]');
    expect(panel.children).toHaveLength(0);
    expect(panel.textContent).toBe('flowchart TD\n    n1["<b>bold</b>"]');
  });

  it('shows the guidance and marks the panel as empty when there is no text', () => {
    showMermaidText(panel, null);
    expect(panel.textContent).toBe(GUIDANCE);
    expect(panel.getAttribute('data-empty')).toBe('true');
  });

  it('goes from text back to the guidance', () => {
    showMermaidText(panel, TEXT);
    showMermaidText(panel, null);
    expect(panel.textContent).toBe(GUIDANCE);
    expect(panel.getAttribute('data-empty')).toBe('true');
  });

  it('goes from the guidance to text', () => {
    showMermaidText(panel, null);
    showMermaidText(panel, TEXT);
    expect(panel.textContent).toBe(TEXT);
    expect(panel.getAttribute('data-empty')).toBe('false');
  });
});
