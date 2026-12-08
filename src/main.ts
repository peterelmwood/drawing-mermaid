import { startApp } from './ui/app';
import { localStorageOrNull } from './ui/io/preferences';
import { renderWithMermaid, warmUpMermaid } from './ui/panels/mermaid-loader';

// Connects the app to the real browser. Everything else is in src/ui and src/core.

const app = startApp({
  page: document,
  view: window,
  timers: {
    set: (callback, delayMs) => window.setTimeout(callback, delayMs),
    clear: (handle) => {
      window.clearTimeout(handle as number);
    },
  },
  storage: localStorageOrNull(window),
  // Missing on pages that are not served securely, whatever the type says.
  clipboard: (navigator as Partial<Navigator>).clipboard,
  urls: URL,
  render: renderWithMermaid,
  context: (canvas) => canvas.getContext('2d'),
  pixelRatio: () => window.devicePixelRatio,
  observeResize: (element, onResize) => {
    new ResizeObserver(onResize).observe(element);
  },
  confirm: (message) => window.confirm(message),
  now: () => performance.now(),
});

// Fetch the preview's renderer in the background once the page is idle, so that the first
// preview does not wait for it and first ink does not wait for anything (research R8). Like
// every preview render, it is kept away from a stroke in progress.
const WARM_UP_RETRY_MS = 500;
const warmUp = (): void => {
  if (app.drawing) {
    window.setTimeout(warmUp, WARM_UP_RETRY_MS);
    return;
  }
  warmUpMermaid().then(
    () => {
      // From here on the preview needs nothing more from the network (ui-contract, Data hooks).
      const preview = document.querySelector<HTMLElement>('[data-testid="mermaid-preview"]');
      if (preview !== null) {
        preview.dataset.renderer = 'ready';
      }
    },
    // If it cannot be fetched now, the first preview tries again.
    () => undefined,
  );
};
if (typeof window.requestIdleCallback === 'function') {
  window.requestIdleCallback(warmUp, { timeout: 3000 });
} else {
  window.setTimeout(warmUp, WARM_UP_RETRY_MS);
}
