export type StatusKind = 'info' | 'error';

/** The polite live region where confirmations and errors are shown and announced. */
export interface Status {
  show(message: string, kind?: StatusKind): void;
  clear(): void;
}

export function createStatus(element: HTMLElement): Status {
  return {
    show(message, kind = 'info') {
      element.dataset.kind = kind;
      element.textContent = message;
    },
    clear() {
      delete element.dataset.kind;
      element.textContent = '';
    },
  };
}
