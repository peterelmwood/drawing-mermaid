// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LabelEditor } from '../../../src/ui/canvas/label-editor';
import { byTestId } from '../../../src/ui/panels/toolbar';
import { box } from '../../support/builders';
import { pointerEvent } from '../../support/fakes';
import { loadPage } from '../../support/page';

const BOX = box(10, 20, 140, 30);

let host: HTMLElement;
let onConfirm: ReturnType<typeof vi.fn<(elementId: string, text: string) => void>>;
let editor: LabelEditor;

beforeEach(() => {
  host = byTestId(loadPage(), 'canvas');
  onConfirm = vi.fn<(elementId: string, text: string) => void>();
  editor = new LabelEditor({ host, onConfirm });
});

function fields(): HTMLInputElement[] {
  return [...document.querySelectorAll<HTMLInputElement>('[data-testid="label-editor"]')];
}

/** The open field; fails when there is not exactly one. */
function field(): HTMLInputElement {
  const found = fields();
  expect(found).toHaveLength(1);
  return found[0]!;
}

function press(target: HTMLElement, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

/**
 * Makes removing the field take its focus away, with a `blur` event, as browsers do when a
 * focused element is removed. jsdom removes it silently.
 */
function blurOnRemoval(target: HTMLInputElement): void {
  const remove = target.remove.bind(target);
  target.remove = () => {
    remove();
    target.dispatchEvent(new FocusEvent('blur'));
  };
}

describe('LabelEditor', () => {
  describe('open', () => {
    it('adds one text field with the test id "label-editor" inside the host', () => {
      editor.open('n1', 'Start', BOX);
      const input = field();
      expect(input).toBeInstanceOf(HTMLInputElement);
      expect(input.type).toBe('text');
      expect(input.parentElement).toBe(host);
      expect(host.querySelectorAll('input')).toHaveLength(1);
    });

    it('places and sizes the field from the box', () => {
      editor.open('n1', 'Start', box(12.5, 20, 140, 30));
      const { style } = field();
      expect(style.left).toBe('12.5px');
      expect(style.top).toBe('20px');
      expect(style.width).toBe('140px');
      expect(style.height).toBe('30px');
    });

    it('holds the current label', () => {
      editor.open('n1', 'Start', BOX);
      expect(field().value).toBe('Start');
    });

    it('is empty for an element without a label', () => {
      editor.open('n1', null, BOX);
      expect(field().value).toBe('');
    });

    it('has the focus, with its text selected', () => {
      editor.open('n1', 'Start', BOX);
      const input = field();
      expect(document.activeElement).toBe(input);
      expect(input.selectionStart).toBe(0);
      expect(input.selectionEnd).toBe(5);
    });

    it('takes at most 100 characters', () => {
      editor.open('n1', 'Start', BOX);
      expect(field().maxLength).toBe(100);
    });

    it('has an accessible name', () => {
      editor.open('n1', 'Start', BOX);
      expect(field().getAttribute('aria-label')).toBe('Label');
    });

    it('reports nothing by opening', () => {
      editor.open('n1', 'Start', BOX);
      expect(onConfirm).not.toHaveBeenCalled();
    });
  });

  describe('Enter', () => {
    it('confirms with what was typed and removes the field', () => {
      editor.open('n1', 'Start', BOX);
      const input = field();
      input.value = 'Begin here';
      const event = press(input, 'Enter');
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith('n1', 'Begin here');
      expect(fields()).toHaveLength(0);
      expect(input.isConnected).toBe(false);
      expect(event.defaultPrevented).toBe(true);
    });

    it('confirms an unchanged label too; the caller decides whether anything changed', () => {
      editor.open('e1', null, BOX);
      press(field(), 'Enter');
      expect(onConfirm.mock.calls).toEqual([['e1', '']]);
    });
  });

  describe('Escape', () => {
    it('removes the field without confirming', () => {
      editor.open('n1', 'Start', BOX);
      const input = field();
      input.value = 'Something else';
      const event = press(input, 'Escape');
      expect(onConfirm).not.toHaveBeenCalled();
      expect(fields()).toHaveLength(0);
      expect(event.defaultPrevented).toBe(true);
    });

    it('does not confirm when removing the field takes its focus away', () => {
      editor.open('n1', 'Start', BOX);
      const input = field();
      blurOnRemoval(input);
      press(input, 'Escape');
      expect(onConfirm).not.toHaveBeenCalled();
      expect(fields()).toHaveLength(0);
    });
  });

  describe('other keys', () => {
    it.each(['a', ' ', 'Tab', 'Backspace', 'ArrowLeft'])('%j is left to the field', (key) => {
      editor.open('n1', 'Start', BOX);
      const event = press(field(), key);
      expect(event.defaultPrevented).toBe(false);
      expect(onConfirm).not.toHaveBeenCalled();
      expect(editor.isOpen).toBe(true);
      expect(fields()).toHaveLength(1);
    });
  });

  describe('moving on to something else', () => {
    it('confirms with what was typed and removes the field', () => {
      editor.open('n1', 'Start', BOX);
      const input = field();
      input.value = 'Begin';
      input.blur();
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith('n1', 'Begin');
      expect(fields()).toHaveLength(0);
      expect(editor.isOpen).toBe(false);
    });
  });

  describe('confirming', () => {
    it('is reported exactly once, even though removing the field takes its focus away', () => {
      editor.open('n1', 'Start', BOX);
      const input = field();
      blurOnRemoval(input);
      input.value = 'Begin';
      press(input, 'Enter');
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith('n1', 'Begin');
    });

    it('is reported once when Enter is followed by the loss of focus', () => {
      editor.open('n1', 'Start', BOX);
      const input = field();
      press(input, 'Enter');
      input.dispatchEvent(new FocusEvent('blur'));
      press(input, 'Enter');
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    it('can be asked for by the app', () => {
      editor.open('n1', 'Start', BOX);
      field().value = 'Begin';
      editor.confirm();
      expect(onConfirm.mock.calls).toEqual([['n1', 'Begin']]);
      expect(fields()).toHaveLength(0);
    });
  });

  describe('cancelling', () => {
    it('can be asked for by the app, and reports nothing', () => {
      editor.open('n1', 'Start', BOX);
      field().value = 'Begin';
      editor.cancel();
      expect(onConfirm).not.toHaveBeenCalled();
      expect(fields()).toHaveLength(0);
      expect(editor.isOpen).toBe(false);
    });
  });

  describe('isOpen', () => {
    it('is false before a label is typed, true while it is, and false after', () => {
      expect(editor.isOpen).toBe(false);
      editor.open('n1', 'Start', BOX);
      expect(editor.isOpen).toBe(true);
      press(field(), 'Enter');
      expect(editor.isOpen).toBe(false);
    });

    it('is false after Escape', () => {
      editor.open('n1', 'Start', BOX);
      press(field(), 'Escape');
      expect(editor.isOpen).toBe(false);
    });

    it('is true again when the editor is opened again', () => {
      editor.open('n1', 'Start', BOX);
      press(field(), 'Escape');
      editor.open('n2', null, BOX);
      expect(editor.isOpen).toBe(true);
      expect(fields()).toHaveLength(1);
    });
  });

  describe('opening while a label is being typed', () => {
    it('confirms the first edit and opens the second', () => {
      editor.open('n1', 'Start', BOX);
      field().value = 'Begin';
      editor.open('n2', null, box(200, 100, 160, 30));

      expect(onConfirm.mock.calls).toEqual([['n1', 'Begin']]);
      const input = field();
      expect(input.value).toBe('');
      expect(input.style.left).toBe('200px');
      expect(input.style.width).toBe('160px');
      expect(document.activeElement).toBe(input);
      expect(editor.isOpen).toBe(true);

      input.value = 'End';
      press(input, 'Enter');
      expect(onConfirm.mock.calls).toEqual([
        ['n1', 'Begin'],
        ['n2', 'End'],
      ]);
    });
  });

  describe('when no label is being typed', () => {
    it('confirm does nothing', () => {
      editor.confirm();
      expect(onConfirm).not.toHaveBeenCalled();
      expect(editor.isOpen).toBe(false);
    });

    it('cancel does nothing', () => {
      editor.cancel();
      expect(onConfirm).not.toHaveBeenCalled();
      expect(editor.isOpen).toBe(false);
    });

    it('confirm does nothing after the edit was confirmed', () => {
      editor.open('n1', 'Start', BOX);
      editor.confirm();
      editor.confirm();
      editor.cancel();
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    it('confirm does nothing after the edit was cancelled', () => {
      editor.open('n1', 'Start', BOX);
      editor.cancel();
      editor.confirm();
      expect(onConfirm).not.toHaveBeenCalled();
    });
  });

  describe('pressing inside the field', () => {
    it('does not reach the host, so no stroke starts underneath', () => {
      const onHost = vi.fn();
      host.addEventListener('pointerdown', onHost);
      editor.open('n1', 'Start', BOX);

      field().dispatchEvent(pointerEvent('pointerdown', { x: 20, y: 30 }));
      expect(onHost).not.toHaveBeenCalled();
      expect(editor.isOpen).toBe(true);

      // A press on the host itself still does.
      host.dispatchEvent(pointerEvent('pointerdown', { x: 300, y: 300 }));
      expect(onHost).toHaveBeenCalledTimes(1);
    });
  });
});
