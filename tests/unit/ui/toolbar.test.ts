// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { byTestId, createToolbar, type ToolbarHandlers } from '../../../src/ui/panels/toolbar';
import { loadPage } from '../../support/page';

let page: Document;

beforeEach(() => {
  page = loadPage();
});

describe('byTestId', () => {
  it('finds the element with the test id', () => {
    const status = byTestId(page, 'status');
    expect(status.tagName).toBe('P');
    expect(status.getAttribute('data-testid')).toBe('status');
  });

  it('finds an element of the kind that is asked for', () => {
    const field = byTestId(page, 'pause-seconds', HTMLInputElement);
    expect(field).toBeInstanceOf(HTMLInputElement);
    expect(field.type).toBe('number');
    expect(byTestId(page, 'undo', HTMLButtonElement).textContent).toBe('Undo');
  });

  it('looks only inside the root it is given', () => {
    const toolbar = byTestId(page, 'toolbar');
    expect(byTestId(toolbar, 'save').textContent.trim()).toBe('Save');
    expect(() => byTestId(toolbar, 'status')).toThrow(
      'the page has no HTMLElement with the test id "status"',
    );
  });

  it('throws a clear error when no element has the test id', () => {
    expect(() => byTestId(page, 'missing')).toThrow(
      new Error('the page has no HTMLElement with the test id "missing"'),
    );
  });

  it('throws a clear error when the element is of the wrong kind', () => {
    expect(() => byTestId(page, 'undo', HTMLInputElement)).toThrow(
      new Error('the page has no HTMLInputElement with the test id "undo"'),
    );
    expect(() => byTestId(page, 'status', HTMLButtonElement)).toThrow(
      new Error('the page has no HTMLButtonElement with the test id "status"'),
    );
  });
});

describe('createToolbar', () => {
  const commands = [
    ['undo', 'undo'],
    ['redo', 'redo'],
    ['new', 'newDrawing'],
    ['open', 'open'],
    ['save', 'save'],
    ['copy', 'copy'],
  ] as const satisfies readonly (readonly [string, keyof ToolbarHandlers])[];

  function handlers(): { [K in keyof ToolbarHandlers]: ReturnType<typeof vi.fn<() => void>> } {
    return {
      undo: vi.fn<() => void>(),
      redo: vi.fn<() => void>(),
      newDrawing: vi.fn<() => void>(),
      open: vi.fn<() => void>(),
      save: vi.fn<() => void>(),
      copy: vi.fn<() => void>(),
    };
  }

  const everythingAvailable = { canUndo: true, canRedo: true, canCopy: true, dirty: true };

  it.each(commands)('the %s button calls its handler once for each click', (testId, name) => {
    const bound = handlers();
    createToolbar(page, bound).update(everythingAvailable);
    const button = byTestId(page, testId, HTMLButtonElement);

    button.click();
    for (const [, other] of commands) {
      expect(bound[other]).toHaveBeenCalledTimes(other === name ? 1 : 0);
    }

    button.click();
    expect(bound[name]).toHaveBeenCalledTimes(2);
  });

  it('calls nothing before a button is clicked', () => {
    const bound = handlers();
    createToolbar(page, bound).update(everythingAvailable);
    for (const [, name] of commands) {
      expect(bound[name]).not.toHaveBeenCalled();
    }
  });

  it.each(['undo', 'redo', 'copy'] as const)(
    'a click on the %s button does nothing while the command is unavailable',
    (name) => {
      const bound = handlers();
      createToolbar(page, bound).update({
        canUndo: false,
        canRedo: false,
        canCopy: false,
        dirty: false,
      });
      byTestId(page, name, HTMLButtonElement).click();
      expect(bound[name]).not.toHaveBeenCalled();
    },
  );

  const flags = [false, true];
  const states = flags.flatMap((canUndo) =>
    flags.flatMap((canRedo) =>
      flags.flatMap((canCopy) => flags.map((dirty) => ({ canUndo, canRedo, canCopy, dirty }))),
    ),
  );

  it.each(states)(
    'update shows canUndo $canUndo, canRedo $canRedo, canCopy $canCopy, dirty $dirty',
    (state) => {
      const toolbar = createToolbar(page, handlers());
      // Start from the opposite of every flag, so that each one has to be set.
      toolbar.update({
        canUndo: !state.canUndo,
        canRedo: !state.canRedo,
        canCopy: !state.canCopy,
        dirty: !state.dirty,
      });
      toolbar.update(state);

      expect(byTestId(page, 'undo', HTMLButtonElement).disabled).toBe(!state.canUndo);
      expect(byTestId(page, 'redo', HTMLButtonElement).disabled).toBe(!state.canRedo);
      expect(byTestId(page, 'copy', HTMLButtonElement).disabled).toBe(!state.canCopy);
      expect(byTestId(page, 'unsaved').hidden).toBe(!state.dirty);
    },
  );

  it('never disables New, Open and Save', () => {
    const toolbar = createToolbar(page, handlers());
    toolbar.update({ canUndo: false, canRedo: false, canCopy: false, dirty: false });
    for (const testId of ['new', 'open', 'save']) {
      expect(byTestId(page, testId, HTMLButtonElement).disabled).toBe(false);
    }
  });

  it('refuses a page without one of its buttons', () => {
    byTestId(page, 'copy').remove();
    expect(() => createToolbar(page, handlers())).toThrow(
      'the page has no HTMLButtonElement with the test id "copy"',
    );
  });
});
