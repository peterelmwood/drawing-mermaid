// Records the current accuracy as the baseline that the accuracy gate must not fall below:
// how many sketches match, and which ones. Run with `bun run accuracy:baseline` after a
// deliberate change to recognition.
//
// A sketch that matched at the last recorded baseline must still match (specs/002, FR-074);
// the gate refuses to record a baseline that drops one. The one way round that is to name the
// sketch here, which is a statement that its expected diagram was changed on purpose.

import { spawnSync } from 'node:child_process';

/** Sketches whose expected diagram was changed on purpose since the last baseline. */
const RELABELLED: readonly string[] = ['late-arrowhead-1', 'late-arrowhead-2'];

const result = spawnSync(
  'bun',
  ['x', 'vitest', 'run', '--config', 'vitest.gates.config.ts', 'tests/corpus'],
  {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, UPDATE_BASELINE: '1', RELABELLED_SKETCHES: RELABELLED.join(',') },
  },
);
process.exit(result.status ?? 1);
