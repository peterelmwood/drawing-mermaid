// Records the current accuracy as the baseline that the accuracy gate must not fall below.
// Run with `npm run accuracy:baseline` after a deliberate change to recognition.

import { spawnSync } from 'node:child_process';

const result = spawnSync(
  'npx',
  ['vitest', 'run', '--config', 'vitest.gates.config.ts', 'tests/corpus'],
  { stdio: 'inherit', shell: true, env: { ...process.env, UPDATE_BASELINE: '1' } },
);
process.exit(result.status ?? 1);
