import type { Bounds } from '../../core/geometry';
import { MAX_LABEL_LENGTH } from '../../core/model';

export interface LabelEditorOptions {
  /** The drawing surface; the text field is placed over it. */
  readonly host: HTMLElement;
  /** Called with what was typed when the edit is confirmed. */
  readonly onConfirm: (elementId: string, text: string) => void;
}

/**
 * The single-line text field for typing an element's label (contracts/ui-contract.md, Label
 * editing): it opens over the element with the current label selected; Enter confirms, Escape
 * cancels, and moving on to something else confirms.
 */
export class LabelEditor {
  private field: HTMLInputElement | null = null;
  private elementId: string | null = null;

  constructor(private readonly options: LabelEditorOptions) {}

  /** Whether a label is being typed. */
  get isOpen(): boolean {
    return this.field !== null;
  }

  /** Opens the field over `box` for the element, holding its current label (`null` for none). */
  open(elementId: string, label: string | null, box: Bounds): void {
    this.confirm();
    const field = this.options.host.ownerDocument.createElement('input');
    field.type = 'text';
    field.className = 'label-editor';
    field.dataset.testid = 'label-editor';
    field.maxLength = MAX_LABEL_LENGTH;
    field.value = label ?? '';
    field.setAttribute('aria-label', 'Label');
    field.autocomplete = 'off';
    field.spellcheck = false;
    field.style.left = `${box.x}px`;
    field.style.top = `${box.y}px`;
    field.style.width = `${box.width}px`;
    field.style.height = `${box.height}px`;

    field.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.confirm();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.cancel();
      }
    });
    field.addEventListener('blur', () => {
      this.confirm();
    });
    // Pressing inside the field edits text; it must not start a stroke underneath.
    field.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
    });

    this.field = field;
    this.elementId = elementId;
    this.options.host.append(field);
    field.focus();
    field.select();
  }

  /** Closes the field and reports what was typed. Does nothing when no label is being typed. */
  confirm(): void {
    const closed = this.close();
    if (closed !== null) {
      this.options.onConfirm(closed.elementId, closed.text);
    }
  }

  /** Closes the field and throws away what was typed. */
  cancel(): void {
    this.close();
  }

  private close(): { elementId: string; text: string } | null {
    const { field, elementId } = this;
    if (field === null || elementId === null) {
      return null;
    }
    // Forget the field before removing it: removing a focused field makes it lose focus,
    // and that must not be taken for a second confirmation.
    this.field = null;
    this.elementId = null;
    const text = field.value;
    field.remove();
    return { elementId, text };
  }
}
