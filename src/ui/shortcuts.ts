export type ShortcutCommand = 'undo' | 'redo' | 'open' | 'save';

/** The parts of a key press that decide a shortcut. */
export type KeyPress = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

/**
 * The command a key press asks for (contracts/ui-contract.md, Commands): Ctrl+Z, Ctrl+Y or
 * Ctrl+Shift+Z, Ctrl+O and Ctrl+S, with Cmd in place of Ctrl on macOS. `null` for anything else.
 */
export function shortcutFor(press: KeyPress): ShortcutCommand | null {
  if (!(press.ctrlKey || press.metaKey) || press.altKey) {
    return null;
  }
  const key = press.key.toLowerCase();
  if (key === 'z') {
    return press.shiftKey ? 'redo' : 'undo';
  }
  if (press.shiftKey) {
    return null;
  }
  switch (key) {
    case 'y':
      return 'redo';
    case 'o':
      return 'open';
    case 's':
      return 'save';
    default:
      return null;
  }
}

/** Whether the element is one the user types text into, where Ctrl+Z belongs to the text. */
export function isTextField(target: EventTarget | null): boolean {
  if (target === null || !('tagName' in target)) {
    return false;
  }
  const element = target as HTMLElement;
  return element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.isContentEditable;
}
