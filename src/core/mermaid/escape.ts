// Label escaping, as fixed by specs/001-sketch-to-mermaid/contracts/mermaid-output.md.

/**
 * The characters written unchanged: letters and digits of any script, the space character and
 * a short list of punctuation. This is an allow-list, so a character nobody thought of is
 * encoded, not passed through.
 */
const UNCHANGED = /^[\p{L}\p{N} .,?!'\-_/+=()%]$/u;

/**
 * The label as it is written between double quotes in Mermaid text. Every character outside
 * the allow-list becomes a Mermaid entity code, `#<decimal code point>;`.
 */
export function escapeLabel(label: string): string {
  let escaped = '';
  // Iterating a string goes by code point, so a character outside the basic plane is one step.
  for (const character of label) {
    escaped += UNCHANGED.test(character) ? character : `#${String(character.codePointAt(0))};`;
  }
  return escaped;
}
