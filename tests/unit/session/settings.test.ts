import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PAUSE_MS,
  DEFAULT_SETTINGS,
  MAX_PAUSE_MS,
  MIN_PAUSE_MS,
  PAUSE_RANGE_MESSAGE,
  PAUSE_STEP_MS,
  isValidPauseMs,
  pauseMsFromSeconds,
  secondsFromPauseMs,
} from '../../../src/core/session';
import { errorOf, unwrap } from '../../support/builders';

describe('pause constants', () => {
  it('allows 0.5 to 10 seconds in steps of a tenth, with 1.5 seconds as the default', () => {
    expect(MIN_PAUSE_MS).toBe(500);
    expect(MAX_PAUSE_MS).toBe(10_000);
    expect(DEFAULT_PAUSE_MS).toBe(1500);
    expect(PAUSE_STEP_MS).toBe(100);
  });

  it('has default settings with the default pause', () => {
    expect(DEFAULT_SETTINGS).toEqual({ pauseMs: 1500 });
  });

  it('tells the user the range when a value is refused', () => {
    expect(PAUSE_RANGE_MESSAGE).toBe('Enter a value from 0.5 to 10 seconds.');
  });
});

describe('isValidPauseMs', () => {
  it.each([500, 600, 1500, 9900, 10_000])('accepts %d', (value) => {
    expect(isValidPauseMs(value)).toBe(true);
  });

  it.each([499, 400, 0, -500, 10_001, 10_100, 20_000])(
    'refuses %d, which is outside the range',
    (value) => {
      expect(isValidPauseMs(value)).toBe(false);
    },
  );

  it.each([501, 550, 1499, 9999])('refuses %d, which is not a whole number of steps', (value) => {
    expect(isValidPauseMs(value)).toBe(false);
  });

  it.each([1500.5, 500.0001, 999.9])('refuses %d, which is not a whole number', (value) => {
    expect(isValidPauseMs(value)).toBe(false);
  });

  it.each([
    ['a string of digits', '1500'],
    ['an empty string', ''],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['null', null],
    ['undefined', undefined],
    ['true', true],
    ['an array holding a valid number', [1500]],
    ['an object', { pauseMs: 1500 }],
  ])('refuses %s', (_name, value) => {
    expect(isValidPauseMs(value)).toBe(false);
  });
});

describe('pauseMsFromSeconds', () => {
  it.each([
    ['1.5', 1500],
    ['2', 2000],
    ['0.5', 500],
    ['10', 10_000],
    ['10.0', 10_000],
    ['.5', 500],
    ['2.', 2000],
    ['02', 2000],
    ['1.50', 1500],
    ['9.9', 9900],
  ])('reads "%s" as %d ms', (text, expected) => {
    expect(unwrap(pauseMsFromSeconds(text))).toBe(expected);
  });

  it('ignores spaces around the number', () => {
    expect(unwrap(pauseMsFromSeconds(' 2 '))).toBe(2000);
    expect(unwrap(pauseMsFromSeconds('\t1.5\n'))).toBe(1500);
  });

  it.each([
    ['1.54', 1500],
    ['1.56', 1600],
    ['1.449', 1400],
    ['2.349', 2300],
    ['.55', 600],
  ])('rounds "%s" to the nearest tenth of a second: %d ms', (text, expected) => {
    expect(unwrap(pauseMsFromSeconds(text))).toBe(expected);
  });

  it.each([
    ['1.55', 1600],
    ['1.45', 1500],
    ['1.25', 1300],
  ])('rounds a value halfway between two tenths up: "%s" gives %d ms', (text, expected) => {
    expect(unwrap(pauseMsFromSeconds(text))).toBe(expected);
  });

  it.each([
    ['0.5', 500],
    ['0.54', 500],
    ['9.96', 10_000],
    ['10', 10_000],
    ['10.0', 10_000],
  ])('accepts "%s", which is inside the range, as %d ms', (text, expected) => {
    expect(unwrap(pauseMsFromSeconds(text))).toBe(expected);
  });

  it.each([
    '0.49',
    '0.46',
    '0.45',
    '0.44',
    '0.4',
    '0',
    '0.0',
    '10.01',
    '10.04',
    '10.06',
    '10.1',
    '11',
    '100',
  ])(
    'refuses "%s", which is outside the range, even where rounding would bring it inside',
    (text) => {
      expect(pauseMsFromSeconds(text)).toEqual({
        ok: false,
        error: 'Enter a value from 0.5 to 10 seconds.',
      });
    },
  );

  it.each([
    '',
    '   ',
    '.',
    'abc',
    '-1',
    '+1',
    '+.5',
    '1e1',
    '.5e1',
    '0x5',
    '1,5',
    '1.5.0',
    '1 5',
    '1.5s',
    's1.5',
    'Infinity',
    'NaN',
  ])('refuses "%s", which is not a plain number', (text) => {
    expect(errorOf(pauseMsFromSeconds(text))).toBe(PAUSE_RANGE_MESSAGE);
  });

  it('always gives a pause the app accepts', () => {
    for (const text of ['0.5', '0.54', '1.55', '3', '7.25', '9.96', '10']) {
      expect(isValidPauseMs(unwrap(pauseMsFromSeconds(text)))).toBe(true);
    }
  });
});

describe('secondsFromPauseMs', () => {
  it.each([
    [500, '0.5'],
    [1500, '1.5'],
    [2000, '2.0'],
    [10_000, '10.0'],
  ])('shows %d ms as "%s"', (pauseMs, expected) => {
    expect(secondsFromPauseMs(pauseMs)).toBe(expected);
  });

  it('gives text that reads back as the same pause', () => {
    for (const pauseMs of [500, 600, 1500, 9900, 10_000]) {
      expect(unwrap(pauseMsFromSeconds(secondsFromPauseMs(pauseMs)))).toBe(pauseMs);
    }
  });
});
