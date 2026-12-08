import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so the built site works from any folder or sub-path.
  base: './',
  resolve: {
    alias: {
      // Not shipped: an unused layout engine under a license this project does not ship
      // (see src/stubs/elkjs.ts and scripts/check-licenses.ts).
      'elkjs/lib/elk.bundled.js': fileURLToPath(new URL('./src/stubs/elkjs.ts', import.meta.url)),
    },
  },
  build: {
    target: 'es2022',
    // Mermaid is loaded as its own chunks in the background (research R8), so its size
    // does not delay first ink.
    chunkSizeWarningLimit: 1000,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
});
