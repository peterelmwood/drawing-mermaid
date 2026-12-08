import * as z from 'zod';

// The structure of a version 1 saved result (docs/file-format.md). This schema checks shape
// only: types, required fields, allowed values, and that nothing unknown is present. The rules
// that relate one part of a file to another (id patterns, references, counters, a history that
// matches its document) belong to the model, which checks them after this schema has passed.

/** The value of `format` in every saved result. */
export const FORMAT_TAG = 'drawing-mermaid';

/** The format version this app writes and the only one it opens. */
export const FORMAT_VERSION = 1;

// `z.number()` refuses NaN and the infinities, so every number in a file is finite.
const finite = z.number();
const label = z.string().nullable();
const ids = z.array(z.string());

const pointSchema = z.strictObject({ x: finite, y: finite, t: finite });

const strokeSchema = z.strictObject({
  id: z.string(),
  held: z.boolean(),
  points: z.array(pointSchema),
});

const boundsSchema = z.strictObject({
  x: finite,
  y: finite,
  width: finite,
  height: finite,
});

const nodeSchema = z.strictObject({
  id: z.string(),
  shape: z.enum(['rectangle', 'rounded', 'diamond', 'circle']),
  bounds: boundsSchema,
  label,
  strokeIds: ids,
});

const connectionSchema = z.strictObject({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  direction: z.enum(['directed', 'bidirectional', 'undirected']),
  label,
  path: z.array(z.strictObject({ x: finite, y: finite })),
  strokeIds: ids,
});

const conversionSchema = z.strictObject({
  id: z.string(),
  strokeIds: ids,
  nodeIds: ids,
  connectionIds: ids,
});

const documentSchema = z.strictObject({
  strokes: z.array(strokeSchema),
  nodes: z.array(nodeSchema),
  connections: z.array(connectionSchema),
  conversions: z.array(conversionSchema),
  nextIds: z.strictObject({
    stroke: z.int(),
    node: z.int(),
    connection: z.int(),
    conversion: z.int(),
  }),
});

const commandSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('addStroke'), stroke: strokeSchema }),
  z.strictObject({
    kind: z.literal('convert'),
    conversion: conversionSchema,
    nodes: z.array(nodeSchema),
    connections: z.array(connectionSchema),
  }),
  z.strictObject({
    kind: z.literal('setLabel'),
    elementId: z.string(),
    before: label,
    after: label,
  }),
]);

const historySchema = z.strictObject({
  undo: z.array(commandSchema),
  redo: z.array(commandSchema),
});

/** The whole of a version 1 saved result. Unknown fields are refused at every level. */
export const savedResultSchema = z.strictObject({
  format: z.literal(FORMAT_TAG),
  version: z.literal(FORMAT_VERSION),
  mermaid: z.string().nullable(),
  document: documentSchema,
  history: historySchema,
});

/** A saved result whose structure has been checked. */
export type SavedResult = z.infer<typeof savedResultSchema>;
