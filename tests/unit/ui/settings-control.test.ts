// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createPauseControl, type PauseControl } from '../../../src/ui/panels/settings-control';
import { byTestId } from '../../../src/ui/panels/toolbar';
import { loadPage } from '../../support/page';

const RANGE_MESSAGE = 'Enter a value from 0.5 to 10 seconds.';

interface Fixture {
  readonly input: HTMLInputElement;
  readonly control: PauseControl;
  readonly onChange: ReturnType<typeof vi.fn<(pauseMs: number) => void>>;
  readonly onInvalid: ReturnType<typeof vi.fn<(message: string) => void>>;
  /** Types a value into the field and leaves it. */
  readonly enter: (value: string) => void;
}

/**
 * A pause control on a plain text field, which, unlike the page's number field in jsdom,
 * holds whatever is typed into it.
 */
function setup(
  initialMs = 1500,
  input: HTMLInputElement = document.createElement('input'),
): Fixture {
  const onChange = vi.fn<(pauseMs: number) => void>();
  const onInvalid = vi.fn<(message: string) => void>();
  const control = createPauseControl(input, { initialMs, onChange, onInvalid });
  return {
    input,
    control,
    onChange,
    onInvalid,
    enter: (value) => {
      input.value = value;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    },
  };
}

describe('createPauseControl', () => {
  it('shows the initial value in seconds with one decimal place', () => {
    const { input, control, onChange, onInvalid } = setup(1500);
    expect(input.value).toBe('1.5');
    expect(control.pauseMs).toBe(1500);
    expect(onChange).not.toHaveBeenCalled();
    expect(onInvalid).not.toHaveBeenCalled();
  });

  it('shows a whole number of seconds with its decimal place too', () => {
    expect(setup(2000).input.value).toBe('2.0');
    expect(setup(10_000).input.value).toBe('10.0');
  });

  it('replaces what the page had in the field', () => {
    const field = byTestId(loadPage(), 'pause-seconds', HTMLInputElement);
    expect(field.value).toBe('1.5');
    expect(setup(700, field).input.value).toBe('0.7');
  });

  it('applies a valid entry, shows it normalised and reports it once in milliseconds', () => {
    const { input, control, onChange, onInvalid, enter } = setup();
    enter('2');
    expect(control.pauseMs).toBe(2000);
    expect(input.value).toBe('2.0');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(2000);
    expect(onInvalid).not.toHaveBeenCalled();
  });

  it('works on the number field of the page', () => {
    const { input, control, onChange, enter } = setup(
      1500,
      byTestId(loadPage(), 'pause-seconds', HTMLInputElement),
    );
    enter('3');
    expect(control.pauseMs).toBe(3000);
    expect(input.value).toBe('3.0');
    expect(onChange.mock.calls).toEqual([[3000]]);
  });

  it('does not report the value that is already in force', () => {
    const { input, control, onChange, onInvalid, enter } = setup();
    enter('2');
    enter('2.0');
    enter('2');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onInvalid).not.toHaveBeenCalled();
    expect(control.pauseMs).toBe(2000);
    expect(input.value).toBe('2.0');
  });

  it('does not report the initial value when it is entered again', () => {
    const { input, onChange, enter } = setup(1500);
    enter('1.5');
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe('1.5');
  });

  it('shows an entry with more decimals as the value it stands for', () => {
    const { input, control, onChange, enter } = setup(1500);
    enter('1.54');
    expect(input.value).toBe('1.5');
    expect(control.pauseMs).toBe(1500);
    expect(onChange).not.toHaveBeenCalled();
    enter('2.26');
    expect(input.value).toBe('2.3');
    expect(onChange.mock.calls).toEqual([[2300]]);
  });

  it('reports each change', () => {
    const { onChange, enter } = setup();
    enter('2');
    enter('0.7');
    enter('1.5');
    expect(onChange.mock.calls).toEqual([[2000], [700], [1500]]);
  });

  it.each(['', 'abc', '0.4', '10.1', '-1'])(
    'refuses %j: explains the range, restores the field and keeps the value',
    (entry) => {
      const { input, control, onChange, onInvalid, enter } = setup(1500);
      enter(entry);
      expect(onInvalid).toHaveBeenCalledTimes(1);
      expect(onInvalid).toHaveBeenCalledWith(RANGE_MESSAGE);
      expect(input.value).toBe('1.5');
      expect(control.pauseMs).toBe(1500);
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it('restores the value in force, not the first one', () => {
    const { input, control, onChange, onInvalid, enter } = setup(1500);
    enter('2');
    enter('99');
    expect(input.value).toBe('2.0');
    expect(control.pauseMs).toBe(2000);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onInvalid.mock.calls).toEqual([[RANGE_MESSAGE]]);
  });

  it('accepts a valid entry after an invalid one', () => {
    const { input, control, onChange, enter } = setup(1500);
    enter('abc');
    enter('4');
    expect(input.value).toBe('4.0');
    expect(control.pauseMs).toBe(4000);
    expect(onChange.mock.calls).toEqual([[4000]]);
  });

  it('accepts the shortest pause, 0.5 seconds', () => {
    const { input, control, onChange, onInvalid, enter } = setup();
    enter('0.5');
    expect(control.pauseMs).toBe(500);
    expect(input.value).toBe('0.5');
    expect(onChange.mock.calls).toEqual([[500]]);
    expect(onInvalid).not.toHaveBeenCalled();
  });

  it('accepts the longest pause, 10 seconds', () => {
    const { input, control, onChange, onInvalid, enter } = setup();
    enter('10');
    expect(control.pauseMs).toBe(10_000);
    expect(input.value).toBe('10.0');
    expect(onChange.mock.calls).toEqual([[10_000]]);
    expect(onInvalid).not.toHaveBeenCalled();
  });
});
