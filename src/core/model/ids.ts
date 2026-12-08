export type IdKind = 'stroke' | 'node' | 'connection' | 'conversion';

const PREFIX: Record<IdKind, string> = {
  stroke: 's',
  node: 'n',
  connection: 'e',
  conversion: 'c',
};

const KIND_BY_PREFIX: Record<string, IdKind> = {
  s: 'stroke',
  n: 'node',
  e: 'connection',
  c: 'conversion',
};

const ID_PATTERN = /^([snec])([1-9][0-9]*)$/;

/** The identifier for the `number`-th entity of a kind, for example `n3`. */
export function formatId(kind: IdKind, number: number): string {
  return `${PREFIX[kind]}${number}`;
}

/** The kind and number of an identifier, or `null` when the text is not a valid identifier. */
export function parseId(id: string): { kind: IdKind; number: number } | null {
  const match = ID_PATTERN.exec(id);
  if (match === null) {
    return null;
  }
  const number = Number(match[2]);
  if (!Number.isSafeInteger(number)) {
    return null;
  }
  return { kind: KIND_BY_PREFIX[match[1]!]!, number };
}

/** The number of an identifier of the given kind, or `null` when it is not one. */
export function idNumber(id: string, kind: IdKind): number | null {
  const parsed = parseId(id);
  return parsed?.kind === kind ? parsed.number : null;
}

/** The name shown for a node that has no label: `Node 3` for `n3`. */
export function placeholderName(nodeId: string): string {
  const number = idNumber(nodeId, 'node');
  return number === null ? 'Node' : `Node ${number}`;
}
