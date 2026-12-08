// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PAUSE_MS } from '../../../src/core/session';
import {
  PAUSE_KEY,
  loadPauseMs,
  localStorageOrNull,
  savePauseMs,
  type PreferenceStorage,
} from '../../../src/ui/io/preferences';

/** A storage that holds the given values. */
function storageWith(values: Record<string, string> = {}): PreferenceStorage & {
  readonly values: Map<string, string>;
} {
  const held = new Map(Object.entries(values));
  return {
    values: held,
    getItem: (key) => held.get(key) ?? null,
    setItem: (key, value) => {
      held.set(key, value);
    },
  };
}

describe('PAUSE_KEY', () => {
  it('is the one key the app stores', () => {
    expect(PAUSE_KEY).toBe('drawing-mermaid.pauseMs');
  });
});

describe('loadPauseMs', () => {
  it('is the default when nothing is stored', () => {
    expect(DEFAULT_PAUSE_MS).toBe(1500);
    expect(loadPauseMs(storageWith())).toBe(1500);
  });

  it('is the default when there is no storage', () => {
    expect(loadPauseMs(null)).toBe(1500);
  });

  it('is the default when reading the storage throws', () => {
    const storage: PreferenceStorage = {
      getItem: () => {
        throw new Error('storage is turned off');
      },
      setItem: () => undefined,
    };
    expect(loadPauseMs(storage)).toBe(1500);
  });

  it.each(['abc', '1500.5', '499', '10001', '1550', '', ' 1500', '2000 ', '-2000', '2e3'])(
    'is the default when %j is stored',
    (stored) => {
      expect(loadPauseMs(storageWith({ [PAUSE_KEY]: stored }))).toBe(1500);
    },
  );

  it.each([
    ['2000', 2000],
    ['500', 500],
    ['10000', 10000],
    ['1500', 1500],
  ])('is the stored value when %j is stored', (stored, expected) => {
    expect(loadPauseMs(storageWith({ [PAUSE_KEY]: stored }))).toBe(expected);
  });

  it('reads only its own key', () => {
    const storage = storageWith({ pauseMs: '2000', 'drawing-mermaid.other': '3000' });
    const getItem = vi.spyOn(storage, 'getItem');
    expect(loadPauseMs(storage)).toBe(1500);
    expect(getItem.mock.calls).toEqual([['drawing-mermaid.pauseMs']]);
  });
});

describe('savePauseMs', () => {
  it('stores the number as text under its key', () => {
    const storage = storageWith();
    savePauseMs(storage, 2000);
    expect([...storage.values]).toEqual([['drawing-mermaid.pauseMs', '2000']]);
  });

  it('stores what loadPauseMs reads back', () => {
    const storage = storageWith();
    savePauseMs(storage, 700);
    expect(loadPauseMs(storage)).toBe(700);
  });

  it('does nothing when there is no storage', () => {
    expect(() => {
      savePauseMs(null, 2000);
    }).not.toThrow();
  });

  it('swallows a storage that refuses to store', () => {
    const setItem = vi.fn(() => {
      throw new Error('storage is full');
    });
    expect(() => {
      savePauseMs({ getItem: () => null, setItem }, 2000);
    }).not.toThrow();
    expect(setItem).toHaveBeenCalledWith('drawing-mermaid.pauseMs', '2000');
  });
});

describe('localStorageOrNull', () => {
  it('is the storage of its source', () => {
    const storage = storageWith() as unknown as Storage;
    expect(localStorageOrNull({ localStorage: storage })).toBe(storage);
  });

  it('is null when reading the storage is not allowed', () => {
    const source = {
      get localStorage(): Storage {
        throw new Error('access is denied');
      },
    };
    expect(localStorageOrNull(source)).toBeNull();
  });
});
