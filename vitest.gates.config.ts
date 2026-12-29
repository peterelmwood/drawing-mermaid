import { defineConfig } from 'vitest/config';

// The accuracy gate (tests/corpus). It is kept out of `bun run test` so that the corpus run stays
// a gate of its own. (The conversion-pass budget gate in tests/perf is a plain Node script.)
export default defineConfig({
  test: {
    include: ['tests/corpus/**/*.gate.ts'],
    environment: 'node',
    testTimeout: 120_000,
    // The gate reports its measurements, which are worth seeing when it passes too.
    silent: false,
  },
});
