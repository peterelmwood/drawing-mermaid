import { defineConfig } from 'vitest/config';

// Tests used by mutation testing: everything that exercises src/core. The UI unit tests and
// the Mermaid-parser validity tests are left out because they do not kill core mutants any
// faster than the core's own tests and would slow every mutant run.
export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/property/**/*.test.ts'],
    exclude: ['tests/unit/ui/**', 'tests/property/mermaid-validity.property.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
  },
});
