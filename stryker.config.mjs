// Mutation testing for the UI-free core (constitution, Principle VI).
// The build fails when the mutation score for src/core drops below 80.

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  mutate: ['src/core/**/*.ts', '!src/core/**/index.ts', '!src/core/model/types.ts'],
  testRunner: 'vitest',
  vitest: {
    configFile: 'vitest.stryker.config.ts',
  },
  checkers: ['typescript'],
  tsconfigFile: 'tsconfig.json',
  incremental: true,
  incrementalFile: 'reports/stryker-incremental.json',
  reporters: ['clear-text', 'progress', 'html', 'json'],
  htmlReporter: { fileName: 'reports/mutation/index.html' },
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  clearTextReporter: { logTests: false, reportTests: false, reportMutants: true },
  thresholds: { high: 90, low: 80, break: 80 },
  coverageAnalysis: 'perTest',
  tempDirName: '.stryker-tmp',
  ignorePatterns: [
    'dist',
    'reports',
    'playwright-report',
    'test-results',
    'specs',
    '.specify',
    '.claude',
  ],
};
