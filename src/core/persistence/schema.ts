import * as z from 'zod';

// The structure of a saved result (docs/file-format.md): version 2, which this app writes,
// and version 1, which it still reads. Version 2 added the hexagon node, the connections a
// conversion amended, and the amendments of a `convert` command; a version 1 file must not
// contain any of them, so each version has its own exact schema. These schemas check shape
// only: types, required fields, allowed values, and that nothing unknown is present. The rules
// that relate one part of a file to another (id patterns, references, counters, a history that
// matches its document) belong to the model, which checks them after this schema has passed.

/** The value of `format` in every saved result. */
export const FORMAT_TAG = 'drawing-mermaid';

/** The format version this app writes. */
export const FORMAT_VERSION = 2;

/** The format versions this app opens. */
export type ReadableVersion = 1 | 2;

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

const connectionSchema = z.strictObject({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  direction: z.enum(['directed', 'bidirectional', 'undirected']),
  label,
  path: z.array(z.strictObject({ x: finite, y: finite })),
  strokeIds: ids,
});

const nextIdsSchema = z.strictObject({
  stroke: z.int(),
  node: z.int(),
  connection: z.int(),
  conversion: z.int(),
});

const addStrokeSchema = z.strictObject({ kind: z.literal('addStroke'), stroke: strokeSchema });
const setLabelSchema = z.strictObject({
  kind: z.literal('setLabel'),
  elementId: z.string(),
  before: label,
  after: label,
});

/** The parts every version shares, around the node, conversion and `convert` of one version. */
function resultSchema<
  Version extends ReadableVersion,
  Node extends z.ZodType,
  Conversion extends z.ZodType,
  Convert extends z.core.$ZodTypeDiscriminable,
>(version: Version, node: Node, conversion: Conversion, convert: Convert) {
  const command = z.discriminatedUnion('kind', [addStrokeSchema, convert, setLabelSchema]);
  return z.strictObject({
    format: z.literal(FORMAT_TAG),
    version: z.literal(version),
    mermaid: z.string().nullable(),
    document: z.strictObject({
      strokes: z.array(strokeSchema),
      nodes: z.array(node),
      connections: z.array(connectionSchema),
      conversions: z.array(conversion),
      nextIds: nextIdsSchema,
    }),
    history: z.strictObject({ undo: z.array(command), redo: z.array(command) }),
  });
}

const nodeFields = { id: z.string(), bounds: boundsSchema, label, strokeIds: ids };
const conversionFields = { id: z.string(), strokeIds: ids, nodeIds: ids, connectionIds: ids };

const nodeSchemaV1 = z.strictObject({
  ...nodeFields,
  shape: z.enum(['rectangle', 'rounded', 'diamond', 'circle']),
});
const conversionSchemaV1 = z.strictObject(conversionFields);

/**
 * The whole of a version 1 saved result, exactly as the first version of the app defined it.
 * It is kept for reading only, and it is never widened: a file that says version 1 and holds
 * anything version 2 added is refused, not guessed at.
 */
export const savedResultSchemaV1 = resultSchema(
  1,
  nodeSchemaV1,
  conversionSchemaV1,
  z.strictObject({
    kind: z.literal('convert'),
    conversion: conversionSchemaV1,
    nodes: z.array(nodeSchemaV1),
    connections: z.array(connectionSchema),
  }),
);

const nodeSchema = z.strictObject({
  ...nodeFields,
  shape: z.enum(['rectangle', 'rounded', 'diamond', 'circle', 'hexagon']),
});
const conversionSchema = z.strictObject({ ...conversionFields, amendedConnectionIds: ids });

/** The whole of a version 2 saved result. Unknown fields are refused at every level. */
export const savedResultSchema = resultSchema(
  2,
  nodeSchema,
  conversionSchema,
  z.strictObject({
    kind: z.literal('convert'),
    conversion: conversionSchema,
    nodes: z.array(nodeSchema),
    connections: z.array(connectionSchema),
    amendments: z.array(z.strictObject({ before: connectionSchema, after: connectionSchema })),
  }),
);

/** A version 1 saved result whose structure has been checked. */
export type SavedResultV1 = z.infer<typeof savedResultSchemaV1>;

/** A saved result of the current version whose structure has been checked. */
export type SavedResult = z.infer<typeof savedResultSchema>;
