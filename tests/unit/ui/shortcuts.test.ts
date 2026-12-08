// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isTextField, shortcutFor, type KeyPress } from '../../../src/ui/shortcuts';

type Modifier = 'ctrl' | 'meta' | 'shift' | 'alt';

function press(key: string, ...modifiers: Modifier[]): KeyPress {
  return {
    key,
    ctrlKey: modifiers.includes('ctrl'),
    metaKey: modifiers.includes('meta'),
    shiftKey: modifiers.includes('shift'),
    altKey: modifiers.includes('alt'),
  };
}

describe('shortcutFor', () => {
  it('Ctrl+Z is undo', () => {
    expect(shortcutFor(press('z', 'ctrl'))).toBe('undo');
  });

  it('Cmd+Z is undo', () => {
    expect(shortcutFor(press('z', 'meta'))).toBe('undo');
  });

  it('Ctrl+Shift+Z is redo', () => {
    expect(shortcutFor(press('z', 'ctrl', 'shift'))).toBe('redo');
  });

  it('Cmd+Shift+Z is redo', () => {
    // With Shift held the browser reports the upper-case letter.
    expect(shortcutFor(press('Z', 'meta', 'shift'))).toBe('redo');
  });

  it('Ctrl+Y is redo', () => {
    expect(shortcutFor(press('y', 'ctrl'))).toBe('redo');
  });

  it('Ctrl+O is open', () => {
    expect(shortcutFor(press('o', 'ctrl'))).toBe('open');
  });

  it('Cmd+O is open', () => {
    expect(shortcutFor(press('o', 'meta'))).toBe('open');
  });

  it('Ctrl+S is save', () => {
    expect(shortcutFor(press('s', 'ctrl'))).toBe('save');
  });

  it('Cmd+S is save', () => {
    expect(shortcutFor(press('s', 'meta'))).toBe('save');
  });

  it.each([
    ['Z', 'undo'],
    ['Y', 'redo'],
    ['O', 'open'],
    ['S', 'save'],
  ] as const)('Ctrl+%s with Caps Lock on is %s', (key, command) => {
    expect(shortcutFor(press(key, 'ctrl'))).toBe(command);
  });

  it.each(['z', 'y', 'o', 's'])('%s without a modifier is nothing', (key) => {
    expect(shortcutFor(press(key))).toBeNull();
  });

  it.each(['z', 'y', 'o', 's'])('Shift+%s alone is nothing', (key) => {
    expect(shortcutFor(press(key, 'shift'))).toBeNull();
  });

  it.each(['z', 'y', 'o', 's'])('Ctrl+Alt+%s is nothing', (key) => {
    expect(shortcutFor(press(key, 'ctrl', 'alt'))).toBeNull();
  });

  it('Cmd+Alt+Z and Ctrl+Alt+Shift+Z are nothing', () => {
    expect(shortcutFor(press('z', 'meta', 'alt'))).toBeNull();
    expect(shortcutFor(press('z', 'ctrl', 'alt', 'shift'))).toBeNull();
  });

  it.each(['s', 'y', 'o'])('Ctrl+Shift+%s is nothing', (key) => {
    expect(shortcutFor(press(key, 'ctrl', 'shift'))).toBeNull();
    expect(shortcutFor(press(key.toUpperCase(), 'ctrl', 'shift'))).toBeNull();
  });

  it.each(['a', 'x', 'Enter', 'Escape', 'Control', '1', ' '])('Ctrl+%j is nothing', (key) => {
    expect(shortcutFor(press(key, 'ctrl'))).toBeNull();
    expect(shortcutFor(press(key, 'ctrl', 'shift'))).toBeNull();
  });
});

describe('isTextField', () => {
  /**
   * An element as a browser would present it. jsdom leaves `isContentEditable` out, so it is
   * given the value a browser reports.
   */
  function element(tag: string, editable = false): HTMLElement {
    const made = document.createElement(tag);
    Object.defineProperty(made, 'isContentEditable', { value: editable });
    return made;
  }

  it('is true for an input', () => {
    expect(isTextField(element('input'))).toBe(true);
  });

  it('is true for a textarea', () => {
    expect(isTextField(element('textarea'))).toBe(true);
  });

  it('is true for an element whose content can be edited', () => {
    expect(isTextField(element('div', true))).toBe(true);
  });

  it('is false for a button', () => {
    expect(isTextField(element('button'))).toBe(false);
  });

  it('is false for an ordinary element', () => {
    expect(isTextField(element('div'))).toBe(false);
  });

  it('is false for no target', () => {
    expect(isTextField(null)).toBe(false);
  });

  it('is false for a target that is not an element', () => {
    expect(isTextField(window)).toBe(false);
    expect(isTextField(document)).toBe(false);
  });
});
