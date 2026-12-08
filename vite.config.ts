import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * The path the site is served from.
 *
 * Without `BASE_PATH` the build uses relative asset paths, so it works from any folder, and
 * `npm run dev`, `npm run preview` and the end-to-end tests serve it at `/`. The GitHub Pages
 * workflow sets `BASE_PATH` to the path of the Pages site (`/drawing-mermaid`), so that the
 * deployed build, and a local preview of it, use that path.
 */
function basePath(): string {
  const path = process.env.BASE_PATH;
  if (path === undefined || path === '') {
    return './';
  }
  return path.endsWith('/') ? path : `${path}/`;
}

export default defineConfig({
  base: basePath(),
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
