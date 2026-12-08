/**
 * Wraps a pure function of one object so that its result for each object is worked out once
 * and then remembered for as long as the object lives.
 *
 * A conversion pass looks at every stroke that is still a sketch, and most of them were looked
 * at by the pass before. Strokes are never changed after they are drawn, so what was found for
 * one stays true, and remembering it keeps a pass quick however much sketch has built up.
 * Only use it for functions whose argument is never modified.
 */
export function remembered<Key extends object, Value>(
  compute: (key: Key) => Value,
): (key: Key) => Value {
  const results = new WeakMap<Key, { readonly value: Value }>();
  return (key) => {
    let result = results.get(key);
    if (result === undefined) {
      result = { value: compute(key) };
      results.set(key, result);
    }
    return result.value;
  };
}
