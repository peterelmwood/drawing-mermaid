// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createStatus, type Status } from '../../../src/ui/panels/status';
import { byTestId } from '../../../src/ui/panels/toolbar';
import { loadPage } from '../../support/page';

describe('createStatus', () => {
  let element: HTMLElement;
  let status: Status;

  beforeEach(() => {
    element = byTestId(loadPage(), 'status');
    status = createStatus(element);
  });

  it('changes nothing until a message is shown', () => {
    expect(element.textContent).toBe('');
    expect(element.hasAttribute('data-kind')).toBe(false);
  });

  it('shows a message as information by default', () => {
    status.show('Mermaid text copied.');
    expect(element.textContent).toBe('Mermaid text copied.');
    expect(element.getAttribute('data-kind')).toBe('info');
  });

  it('shows a message as information when asked to', () => {
    status.show('Saved.', 'info');
    expect(element.getAttribute('data-kind')).toBe('info');
  });

  it('shows an error', () => {
    status.show('Could not copy.', 'error');
    expect(element.textContent).toBe('Could not copy.');
    expect(element.getAttribute('data-kind')).toBe('error');
  });

  it('replaces the message and kind that were shown before', () => {
    status.show('Could not copy.', 'error');
    status.show('Mermaid text copied.');
    expect(element.textContent).toBe('Mermaid text copied.');
    expect(element.getAttribute('data-kind')).toBe('info');
  });

  it('clear empties the text and the kind', () => {
    status.show('Could not copy.', 'error');
    status.clear();
    expect(element.textContent).toBe('');
    expect(element.hasAttribute('data-kind')).toBe(false);
  });

  it('clear does nothing to an empty status', () => {
    status.clear();
    expect(element.textContent).toBe('');
    expect(element.hasAttribute('data-kind')).toBe(false);
  });
});
