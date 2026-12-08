import { MAX_LABEL_LENGTH } from '../model';

// Control characters (line breaks and tabs included) and the Unicode line and paragraph separators.
const LINE_BREAKS_AND_CONTROLS = /[\p{Cc}\p{Zl}\p{Zp}]+/gu;

/**
 * Turns what was typed into a label that meets the field rules (data-model.md `Node.label`):
 * one line, trimmed, at most 100 characters. Text with nothing in it gives `null`, which means
 * "no label": a node then shows its placeholder name again.
 */
export function normalizeLabel(text: string): string | null {
  let label = text.replace(LINE_BREAKS_AND_CONTROLS, ' ').trim();
  if (label.length > MAX_LABEL_LENGTH) {
    label = label.slice(0, MAX_LABEL_LENGTH);
    // Do not leave half of a two-unit character at the cut.
    const last = label.charCodeAt(label.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) {
      label = label.slice(0, -1);
    }
    label = label.trim();
  }
  return label === '' ? null : label;
}
