import { describe, expect, it } from 'vitest';
import { formatId, idNumber, parseId, placeholderName } from '../../../src/core/model';

describe('formatId', () => {
  it('uses one letter per kind followed by the number', () => {
    expect(formatId('stroke', 1)).toBe('s1');
    expect(formatId('node', 12)).toBe('n12');
    expect(formatId('connection', 3)).toBe('e3');
    expect(formatId('conversion', 40)).toBe('c40');
  });
});

describe('parseId', () => {
  it('reads the kind and number back', () => {
    expect(parseId('s1')).toEqual({ kind: 'stroke', number: 1 });
    expect(parseId('n12')).toEqual({ kind: 'node', number: 12 });
    expect(parseId('e3')).toEqual({ kind: 'connection', number: 3 });
    expect(parseId('c40')).toEqual({ kind: 'conversion', number: 40 });
  });

  it('rejects anything that is not exactly a letter and a positive number', () => {
    for (const bad of [
      '',
      'n',
      '7',
      'x1',
      'n0',
      'n01',
      'n-1',
      'n1.5',
      ' n1',
      'n1 ',
      'nn1',
      'n1a',
      'N1',
    ]) {
      expect(parseId(bad), bad).toBeNull();
    }
  });

  it('rejects numbers too large to be exact', () => {
    expect(parseId('n9007199254740993')).toBeNull();
    expect(parseId('n9007199254740991')).toEqual({ kind: 'node', number: 9007199254740991 });
  });
});

describe('idNumber', () => {
  it('gives the number of an id of the expected kind', () => {
    expect(idNumber('n7', 'node')).toBe(7);
  });

  it('gives null for another kind or for an invalid id', () => {
    expect(idNumber('s7', 'node')).toBeNull();
    expect(idNumber('node7', 'node')).toBeNull();
  });
});

describe('placeholderName', () => {
  it('names a node after its number', () => {
    expect(placeholderName('n3')).toBe('Node 3');
    expect(placeholderName('n25')).toBe('Node 25');
  });

  it('falls back to a bare name for something that is not a node id', () => {
    expect(placeholderName('e3')).toBe('Node');
  });
});
