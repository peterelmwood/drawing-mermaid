import { describe, expect, it } from 'vitest';
import { isValidLabel, MAX_LABEL_LENGTH } from '../../../src/core/model';
import { normalizeLabel } from '../../../src/core/session';

const LINE_FEED = String.fromCharCode(0x0a);
const CARRIAGE_RETURN = String.fromCharCode(0x0d);
const TAB = String.fromCharCode(0x09);
const NUL = String.fromCharCode(0x00);
const ESCAPE = String.fromCharCode(0x1b);
const DELETE = String.fromCharCode(0x7f);
const NEXT_LINE = String.fromCharCode(0x85);
const LINE_SEPARATOR = String.fromCharCode(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);

/** A character outside the basic plane: two UTF-16 units. */
const EMOJI = String.fromCodePoint(0x1f600);

describe('normalizeLabel', () => {
  it('keeps a plain label as it was typed', () => {
    expect(normalizeLabel('Start')).toBe('Start');
  });

  it('removes spaces before and after', () => {
    expect(normalizeLabel('   Start  ')).toBe('Start');
  });

  it('keeps the spaces inside a label, however many', () => {
    expect(normalizeLabel('Check   the  order')).toBe('Check   the  order');
  });

  it.each([
    ['a line feed', LINE_FEED],
    ['a carriage return', CARRIAGE_RETURN],
    ['a tab', TAB],
    ['a NUL character', NUL],
    ['an escape character', ESCAPE],
    ['a delete character', DELETE],
    ['a next-line control character', NEXT_LINE],
    ['a line separator (U+2028)', LINE_SEPARATOR],
    ['a paragraph separator (U+2029)', PARAGRAPH_SEPARATOR],
  ])('turns %s into one space', (_name, character) => {
    expect(normalizeLabel(`Check${character}order`)).toBe('Check order');
  });

  it('turns a run of line breaks and control characters into one space', () => {
    const run = CARRIAGE_RETURN + LINE_FEED + TAB + LINE_SEPARATOR + PARAGRAPH_SEPARATOR + NUL;
    expect(normalizeLabel(`Check${run}order`)).toBe('Check order');
    expect(normalizeLabel(`Check${LINE_FEED}${LINE_FEED}order`)).toBe('Check order');
  });

  it('turns each separate line break into its own space', () => {
    expect(normalizeLabel(`one${LINE_FEED}two${LINE_FEED}three`)).toBe('one two three');
  });

  it('removes line breaks and control characters at the ends', () => {
    expect(normalizeLabel(`${LINE_FEED}${TAB}Start${LINE_SEPARATOR}${CARRIAGE_RETURN}`)).toBe(
      'Start',
    );
  });

  it('gives null for an empty text', () => {
    expect(normalizeLabel('')).toBeNull();
  });

  it.each([
    ['spaces', '    '],
    ['line breaks and tabs', LINE_FEED + TAB + CARRIAGE_RETURN],
    ['separators and control characters', LINE_SEPARATOR + PARAGRAPH_SEPARATOR + NUL],
  ])('gives null for a text of only %s', (_name, text) => {
    expect(normalizeLabel(text)).toBeNull();
  });

  it('keeps a label of exactly 100 characters whole', () => {
    const label = 'a'.repeat(99) + 'z';
    expect(MAX_LABEL_LENGTH).toBe(100);
    expect(normalizeLabel(label)).toBe(label);
  });

  it('removes nothing from the end of a label that is within the limit', () => {
    // Half of a two-unit character on its own: only ever removed where a cut has split it.
    const half = String.fromCharCode(0xd83d);
    expect(normalizeLabel('a'.repeat(99) + half)).toBe('a'.repeat(99) + half);
    expect(normalizeLabel('Start' + half)).toBe('Start' + half);
  });

  it('cuts a label of 101 characters to its first 100', () => {
    expect(normalizeLabel('a'.repeat(99) + 'yz')).toBe('a'.repeat(99) + 'y');
  });

  it('cuts a much longer label to its first 100 characters', () => {
    expect(normalizeLabel('ab'.repeat(300))).toBe('ab'.repeat(50));
  });

  it('counts the length after trimming, so surrounding spaces do not cost characters', () => {
    const label = 'a'.repeat(99) + 'z';
    expect(normalizeLabel(`     ${label}     `)).toBe(label);
  });

  it('trims again when the cut would leave a space at the end', () => {
    const result = normalizeLabel('a'.repeat(99) + ' b');
    expect(result).toBe('a'.repeat(99));
  });

  it('drops the whole character when the cut would split a surrogate pair', () => {
    const result = normalizeLabel('a'.repeat(99) + EMOJI);
    expect(result).toBe('a'.repeat(99));
  });

  it.each([
    ['the lowest', 0x10000],
    ['the highest', 0x10ffff],
  ])('drops a split character whose first half is %s leading surrogate', (_name, codePoint) => {
    expect(normalizeLabel('a'.repeat(99) + String.fromCodePoint(codePoint) + 'b')).toBe(
      'a'.repeat(99),
    );
  });

  it('keeps a two-unit character that fits whole just before the cut', () => {
    const label = 'a'.repeat(98) + EMOJI;
    expect(label).toHaveLength(100);
    expect(normalizeLabel(label + 'b')).toBe(label);
  });

  it.each([
    ['a private-use character', 0xe000],
    ['a full-width letter', 0xff21],
    ['the last character of the basic plane', 0xffff],
  ])('keeps %s that ends the cut label', (_name, codePoint) => {
    const label = 'a'.repeat(99) + String.fromCodePoint(codePoint);
    expect(normalizeLabel(label + 'b')).toBe(label);
  });

  it('trims again when dropping a split character leaves a space at the end', () => {
    expect(normalizeLabel('a'.repeat(98) + ' ' + EMOJI)).toBe('a'.repeat(98));
  });

  it('keeps a long label of two-unit characters valid', () => {
    const result = normalizeLabel('a' + EMOJI.repeat(60));
    expect(result).toBe('a' + EMOJI.repeat(49));
    expect(result).toHaveLength(99);
  });

  it('always gives a label the model accepts', () => {
    const texts = [
      '',
      '   ',
      'Start',
      `  two${LINE_FEED}lines  `,
      TAB + LINE_SEPARATOR,
      'a'.repeat(100),
      'a'.repeat(250),
      'a'.repeat(99) + ' b',
      'a'.repeat(99) + EMOJI,
      'a'.repeat(98) + ' ' + EMOJI,
      ` ${LINE_FEED}`.repeat(80) + 'x'.repeat(120),
      EMOJI.repeat(80),
    ];
    for (const text of texts) {
      const label = normalizeLabel(text);
      expect(isValidLabel(label)).toBe(true);
      expect(label === null || label.length <= 100).toBe(true);
    }
  });
});
