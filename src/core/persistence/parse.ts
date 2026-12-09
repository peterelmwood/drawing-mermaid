import { historyProblem, validateDocument, type EditState } from '../model';
import {
  FORMAT_TAG,
  FORMAT_VERSION,
  savedResultSchema,
  savedResultSchemaV1,
  type SavedResultV1,
} from './schema';

/**
 * The largest saved result that is opened: 20 MB. The parser counts characters, which are
 * never more than the bytes of the file, so a caller can refuse a larger file by its size in
 * bytes before reading it.
 */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export const MESSAGE_TOO_LARGE =
  'This file is too large to be a drawing-mermaid result. Choose a file that was saved from this app.';
export const MESSAGE_NOT_JSON =
  'This file is not a drawing-mermaid result, or it is damaged. Choose a file that was saved from this app.';
export const MESSAGE_NOT_A_RESULT =
  'This file is not a drawing-mermaid result. Choose a file that was saved from this app.';
export const MESSAGE_NEWER_VERSION =
  'This file was made by a newer version of drawing-mermaid. Update the app to open it.';
export const MESSAGE_DAMAGED =
  'This file is damaged and cannot be opened. Your current drawing has not been changed.';

/** The number of the validation check that refused a file (docs/file-format.md, Validation). */
export type RefusalCheck = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** A reopened drawing, or why the file was refused: for the user, and in detail for developers. */
export type ParseResult =
  | { readonly ok: true; readonly value: EditState }
  | {
      readonly ok: false;
      readonly error: string;
      readonly check: RefusalCheck;
      readonly detail: string;
    };

function refuse(check: RefusalCheck, error: string, detail: string): ParseResult {
  return { ok: false, error, check, detail };
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * A version 1 result as the current model holds it. Version 1 had no amended connections, so
 * every conversion amends none and every `convert` command carries no amendments. Nothing
 * else is touched: the drawing and its history are exactly the ones that were saved.
 */
function fromVersion1(saved: SavedResultV1): EditState {
  const upgrade = (commands: SavedResultV1['history']['undo']): EditState['history']['undo'] =>
    commands.map((command) =>
      command.kind === 'convert'
        ? {
            ...command,
            conversion: { ...command.conversion, amendedConnectionIds: [] },
            amendments: [],
          }
        : command,
    );
  return {
    document: {
      ...saved.document,
      conversions: saved.document.conversions.map((conversion) => ({
        ...conversion,
        amendedConnectionIds: [],
      })),
    },
    history: { undo: upgrade(saved.history.undo), redo: upgrade(saved.history.redo) },
  };
}

/**
 * Reads the text of a saved-result file, of the current version or of version 1. The checks run in the order of the format
 * description and stop at the first that fails; a refused file never yields a drawing.
 */
export function parseSavedResult(text: string): ParseResult {
  if (text.length > MAX_FILE_BYTES) {
    return refuse(
      0,
      MESSAGE_TOO_LARGE,
      `the text has ${text.length} characters; the limit is ${MAX_FILE_BYTES}`,
    );
  }

  let top: unknown;
  try {
    top = JSON.parse(text);
  } catch (error) {
    return refuse(1, MESSAGE_NOT_JSON, `not valid JSON: ${String(error)}`);
  }

  if (!isJsonObject(top)) {
    return refuse(2, MESSAGE_NOT_A_RESULT, 'the top level is not an object');
  }
  if (top.format !== FORMAT_TAG) {
    return refuse(2, MESSAGE_NOT_A_RESULT, `"format" is not "${FORMAT_TAG}"`);
  }

  // The version is judged before the rest of the structure: a file from a newer app may hold
  // fields this app has never heard of, and it must be reported as newer, not as damaged.
  const { version } = top;
  if (typeof version === 'number' && Number.isInteger(version) && version > FORMAT_VERSION) {
    return refuse(
      3,
      MESSAGE_NEWER_VERSION,
      `version ${version} is newer than version ${FORMAT_VERSION}`,
    );
  }
  if (version !== FORMAT_VERSION && version !== 1) {
    return refuse(3, MESSAGE_DAMAGED, `"version" is not 1 or ${FORMAT_VERSION}`);
  }

  // Each version is checked against its own structure, so a version 1 file is held to
  // exactly what the first version of the app could have written.
  // The stored `mermaid` text is left behind: the app regenerates it from the document.
  let state: EditState;
  const parsed =
    version === 1 ? savedResultSchemaV1.safeParse(top) : savedResultSchema.safeParse(top);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    const where = issue.path.length === 0 ? 'top level' : issue.path.map(String).join('.');
    return refuse(4, MESSAGE_DAMAGED, `${where}: ${issue.message}`);
  }
  if (parsed.data.version === 1) {
    state = fromVersion1(parsed.data);
  } else {
    state = { document: parsed.data.document, history: parsed.data.history };
  }

  const valid = validateDocument(state.document);
  if (!valid.ok) {
    return refuse(5, MESSAGE_DAMAGED, valid.error);
  }

  const problem = historyProblem(state);
  if (problem !== null) {
    return refuse(6, MESSAGE_DAMAGED, problem);
  }
  return { ok: true, value: state };
}
