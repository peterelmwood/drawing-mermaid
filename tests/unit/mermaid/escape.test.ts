import { describe, expect, it } from 'vitest';
import { escapeLabel } from '../../../src/core/mermaid';

describe('escapeLabel', () => {
  it('reproduces every example in the contract', () => {
    expect(escapeLabel('Is it valid?')).toBe('Is it valid?');
    expect(escapeLabel('Say "hi"')).toBe('Say #34;hi#34;');
    expect(escapeLabel('a < b & c')).toBe('a #60; b #38; c');
    expect(escapeLabel('#1 [draft]')).toBe('#35;1 #91;draft#93;');
    expect(escapeLabel('Step 2: check')).toBe('Step 2#58; check');
  });

  it('writes letters, digits and the space unchanged', () => {
    const plain = 'abcdefghijklmnopqrstuvwxyz ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789';
    expect(escapeLabel(plain)).toBe(plain);
  });

  it('writes exactly the allowed punctuation unchanged', () => {
    const allowed = ".,?!'-_/+=()%";
    expect(escapeLabel(allowed)).toBe(allowed);
  });

  it('encodes every other printable ASCII character as its decimal code point', () => {
    const allowed = new Set(" .,?!'-_/+=()%");
    for (let code = 32; code < 127; code += 1) {
      const character = String.fromCharCode(code);
      const expected =
        allowed.has(character) || /[A-Za-z0-9]/.test(character) ? character : `#${String(code)};`;
      expect(escapeLabel(character), `character ${String(code)}`).toBe(expected);
    }
  });

  it('encodes the characters that Mermaid or HTML would read as syntax', () => {
    expect(escapeLabel('"')).toBe('#34;');
    expect(escapeLabel('#')).toBe('#35;');
    expect(escapeLabel('&')).toBe('#38;');
    expect(escapeLabel('*')).toBe('#42;');
    expect(escapeLabel(':')).toBe('#58;');
    expect(escapeLabel(';')).toBe('#59;');
    expect(escapeLabel('<')).toBe('#60;');
    expect(escapeLabel('>')).toBe('#62;');
    expect(escapeLabel('[')).toBe('#91;');
    expect(escapeLabel('\\')).toBe('#92;');
    expect(escapeLabel(']')).toBe('#93;');
    expect(escapeLabel('`')).toBe('#96;');
    expect(escapeLabel('{')).toBe('#123;');
    expect(escapeLabel('|')).toBe('#124;');
    expect(escapeLabel('}')).toBe('#125;');
  });

  it('writes letters and digits of other scripts unchanged', () => {
    const text = 'Größe café 日本語 Привет ١٢٣';
    expect(escapeLabel(text)).toBe(text);
  });

  it('encodes a character outside the basic plane as one code point', () => {
    expect(escapeLabel('ok 😀')).toBe('ok #128512;');
  });

  it('encodes each character on its own, wherever it is in the label', () => {
    expect(escapeLabel('<a>')).toBe('#60;a#62;');
    expect(escapeLabel('a"b"c')).toBe('a#34;b#34;c');
  });

  it('gives an empty result for an empty label', () => {
    expect(escapeLabel('')).toBe('');
  });
});
