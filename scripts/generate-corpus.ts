// Writes the accuracy corpus: every scene in tests/corpus/scenes.ts, drawn by a seeded
// simulated hand, with the Mermaid text its author would expect. Run with
// `npm run corpus:generate`. The output is deterministic, so running it again without
// changing a scene changes nothing.

import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENES } from '../tests/corpus/scenes';
import { buildScene } from '../tests/support/scene';

/** How many differently drawn copies of each scene to write. */
const VARIANTS = 2;

const directory = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'tests',
  'corpus',
  'sketches',
);

mkdirSync(directory, { recursive: true });
for (const file of readdirSync(directory)) {
  if (file.endsWith('.json')) {
    rmSync(join(directory, file));
  }
}

let written = 0;
SCENES.forEach((scene, index) => {
  for (let variant = 1; variant <= VARIANTS; variant++) {
    const built = buildScene(scene, 1000 + index * 100 + variant);
    const sketch = {
      name: `${built.name}-${String(variant)}`,
      description: built.description,
      // Only the scenes of feature 002 have a group, so older sketch files stay as they were.
      ...(built.group === undefined ? {} : { group: built.group }),
      // Each point is written as [x, y, t] to keep the files small.
      passes: built.passes.map((strokes) =>
        strokes.map((points) => points.map((point) => [point.x, point.y, point.t])),
      ),
      expected: built.expected,
    };
    writeFileSync(join(directory, `${sketch.name}.json`), `${JSON.stringify(sketch)}\n`);
    written++;
  }
});

console.log(`Wrote ${String(written)} sketches to ${directory}`);
