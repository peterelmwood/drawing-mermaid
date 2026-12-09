import type { Command, ConvertCommand } from '../core/model';

// Every message the app shows. Each says what happened and, for an error, what to do next
// (FR-048, contracts/ui-contract.md Messages).

export const GUIDANCE =
  'Draw boxes, circles or diamonds on the canvas and join them with lines or arrows. ' +
  'When you stop drawing for a moment, your sketch becomes a Mermaid flowchart and its text appears here.';

export const COPY_SUCCEEDED = 'Mermaid text copied.';
export const COPY_FAILED = 'Could not copy. Select the text and copy it manually.';
export const PREVIEW_FAILED =
  'The preview could not be drawn. The Mermaid text is still correct and can be copied.';
export const FILE_UNREADABLE =
  'The file could not be read. Check that it still exists, then try opening it again.';
export const CONFIRM_DISCARD =
  'This drawing has changes that have not been saved. Discard them and continue?';
export const NEW_STARTED = 'Started a new drawing.';

export function savedAs(fileName: string): string {
  return `Saved as ${fileName}.`;
}

export function opened(fileName: string): string {
  return `Opened ${fileName}.`;
}

function count(amount: number, singular: string): string {
  return `${amount} ${singular}${amount === 1 ? '' : 's'}`;
}

/**
 * What a conversion produced, for example "Converted 2 shapes and 1 connection." A connection
 * that gained an arrowhead was not created by this conversion, so it is counted on its own:
 * "Converted 1 shape and updated 1 connection.", or "Updated 1 connection." when that is all.
 */
export function describeConversion(command: ConvertCommand): string {
  const parts: string[] = [];
  if (command.nodes.length > 0) {
    parts.push(count(command.nodes.length, 'shape'));
  }
  if (command.connections.length > 0) {
    parts.push(count(command.connections.length, 'connection'));
  }
  if (command.amendments.length === 0) {
    return `Converted ${parts.join(' and ')}.`;
  }
  const connections = count(command.amendments.length, 'connection');
  if (parts.length === 0) {
    return `Updated ${connections}.`;
  }
  // With two things converted, a comma keeps "and updated" apart from the "and" before it.
  const comma = parts.length > 1 ? ',' : '';
  return `Converted ${parts.join(' and ')}${comma} and updated ${connections}.`;
}

function nameOf(command: Command): string {
  switch (command.kind) {
    case 'addStroke':
      return 'stroke';
    case 'convert':
      return 'conversion';
    case 'setLabel':
      return 'label change';
  }
}

export function describeUndo(command: Command): string {
  const reminder =
    command.kind === 'convert' ? ' Your strokes are back and will stay as you drew them.' : '';
  return `Undid the ${nameOf(command)}.${reminder}`;
}

export function describeRedo(command: Command): string {
  return `Redid the ${nameOf(command)}.`;
}

export function pauseSet(seconds: string): string {
  return `Your sketch is now converted ${seconds} seconds after you stop drawing.`;
}
