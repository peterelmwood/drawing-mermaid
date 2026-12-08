import { describe, expect, it, vi } from 'vitest';
import { remembered } from '../../../src/core/recognition/memo';

describe('remembered', () => {
  it('gives what the function gives', () => {
    const length = remembered((list: readonly number[]) => list.length);
    expect(length([1, 2, 3])).toBe(3);
    expect(length([])).toBe(0);
  });

  it('works the result out once for each object', () => {
    const compute = vi.fn((list: readonly number[]) => ({ total: list.length }));
    const total = remembered(compute);
    const first = [1, 2];
    const second = [1, 2];

    const result = total(first);
    expect(total(first)).toBe(result);
    expect(compute).toHaveBeenCalledTimes(1);

    // An equal list that is another object is worked out for itself.
    expect(total(second)).toEqual(result);
    expect(total(second)).not.toBe(result);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('remembers a result that is undefined or null', () => {
    const nothing = vi.fn((key: object): string | undefined => (key === nothing ? '' : undefined));
    const none = vi.fn((key: object): string | null => (key === none ? '' : null));
    const key = {};
    const rememberedNothing = remembered(nothing);
    const rememberedNone = remembered(none);

    expect(rememberedNothing(key)).toBeUndefined();
    expect(rememberedNothing(key)).toBeUndefined();
    expect(rememberedNone(key)).toBeNull();
    expect(rememberedNone(key)).toBeNull();
    expect(nothing).toHaveBeenCalledTimes(1);
    expect(none).toHaveBeenCalledTimes(1);
  });

  it('keeps the results of two functions apart', () => {
    const key = [1, 2, 3];
    const length = remembered((list: readonly number[]) => list.length);
    const first = remembered((list: readonly number[]) => list[0]);
    expect(length(key)).toBe(3);
    expect(first(key)).toBe(1);
  });
});
