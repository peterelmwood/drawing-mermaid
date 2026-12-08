import { generateMermaid } from '../mermaid';
import type { EditState } from '../model';
import { FORMAT_TAG, FORMAT_VERSION } from './schema';

/** The text of the saved-result file for a drawing and its history. */
export function serialize(state: EditState): string {
  // Compact on purpose: a drawing holds thousands of points, and indentation would multiply
  // the size of the file. Only `document` and `history` are taken from the state, so anything
  // else the caller keeps beside them (such as a session's unsaved-changes flag) stays out.
  return JSON.stringify({
    format: FORMAT_TAG,
    version: FORMAT_VERSION,
    mermaid: generateMermaid(state.document),
    document: state.document,
    history: state.history,
  });
}
