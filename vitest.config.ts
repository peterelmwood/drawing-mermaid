import { defineConfig } from 'vitest/config';

// Unit and property tests. Tests that need a DOM (everything under tests/unit/ui, and the
// tests that load Mermaid) opt in with a `@vitest-environment jsdom` comment at the top.
export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/property/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
  },
});
