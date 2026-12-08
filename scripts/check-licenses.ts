// Checks that every dependency that ships with the app (the production dependencies and
// everything they depend on) has a license that is compatible with this project's MIT
// license (research R9). Development tools are not shipped and are not checked.
//
// Usage: npm run licenses

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Licenses whose terms allow use in an MIT-licensed product without further obligations. */
export const ALLOWED_LICENSES: readonly string[] = [
  'MIT',
  'MIT-0',
  'ISC',
  '0BSD',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  'Unlicense',
  'CC0-1.0',
  'CC-BY-4.0',
  'BlueOak-1.0.0',
  'Zlib',
  'Python-2.0',
];

/**
 * Packages that are installed with a production dependency but are not part of the built
 * app, with the reason. The build is checked for each one's marker text, so an entry here
 * cannot hide a package that is in fact shipped.
 */
export const NOT_SHIPPED: Readonly<Record<string, { reason: string; marker: string }>> = {
  elkjs: {
    reason:
      'replaced by src/stubs/elkjs.ts at build time (vite.config.ts); the ELK layout is not used',
    marker: 'org.eclipse.elk',
  },
};

/** Text that identifies the MIT license in a license file. */
const MIT_TEXT = 'Permission is hereby granted, free of charge, to any person obtaining a copy';

interface LockPackage {
  readonly version?: string;
  readonly license?: string;
  readonly dev?: boolean;
  readonly devOptional?: boolean;
  readonly link?: boolean;
}

interface Lockfile {
  readonly packages: Readonly<Record<string, LockPackage>>;
}

interface Manifest {
  readonly license?: unknown;
  readonly licenses?: unknown;
}

/**
 * Whether a license expression is allowed: a single allowed license, an "OR" of licenses of
 * which at least one is allowed, or an "AND" of licenses that are all allowed.
 */
export function isAllowed(
  expression: string,
  allowed: readonly string[] = ALLOWED_LICENSES,
): boolean {
  const text = expression.trim().replace(/^\((.*)\)$/, '$1');
  if (text.includes(' OR ')) {
    return text.split(' OR ').some((part) => isAllowed(part, allowed));
  }
  if (text.includes(' AND ')) {
    return text.split(' AND ').every((part) => isAllowed(part, allowed));
  }
  return allowed.includes(text);
}

/** The license a package declares, from the lockfile or, failing that, its own manifest. */
function declaredLicense(root: string, path: string, entry: LockPackage): string | null {
  if (typeof entry.license === 'string') {
    return entry.license;
  }
  let manifest: Manifest;
  try {
    manifest = JSON.parse(readFileSync(join(root, path, 'package.json'), 'utf8')) as Manifest;
  } catch {
    return null;
  }
  if (typeof manifest.license === 'string') {
    return manifest.license;
  }
  if (typeof manifest.license === 'object' && manifest.license !== null) {
    const type = (manifest.license as { type?: unknown }).type;
    return typeof type === 'string' ? type : null;
  }
  if (Array.isArray(manifest.licenses)) {
    const types = manifest.licenses
      .map((item: unknown) => (item as { type?: unknown }).type)
      .filter((type): type is string => typeof type === 'string');
    if (types.length > 0) {
      return types.join(' OR ');
    }
  }
  return licenseFromFile(root, path);
}

/** The license named by a package's license file, when its manifest does not declare one. */
function licenseFromFile(root: string, path: string): string | null {
  for (const name of ['LICENSE', 'license', 'LICENSE.md', 'LICENSE.txt', 'license.md']) {
    let text: string;
    try {
      text = readFileSync(join(root, path, name), 'utf8');
    } catch {
      continue;
    }
    // License files wrap their lines differently; compare with the line breaks taken out.
    return text.replace(/\s+/g, ' ').includes(MIT_TEXT) ? 'MIT' : null;
  }
  return null;
}

export interface LicenseProblem {
  readonly name: string;
  readonly version: string;
  readonly license: string | null;
}

/** Every shipped package whose license is missing or not allowed. */
export function findProblems(root: string): { checked: number; problems: LicenseProblem[] } {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')) as Lockfile;
  const problems: LicenseProblem[] = [];
  let checked = 0;
  for (const [path, entry] of Object.entries(lock.packages)) {
    // The empty path is this project; development-only packages are not shipped.
    if (path === '' || entry.dev === true || entry.devOptional === true || entry.link === true) {
      continue;
    }
    const name = path.replace(/^.*node_modules\//, '');
    if (name in NOT_SHIPPED) {
      continue;
    }
    checked += 1;
    const license = declaredLicense(root, path, entry);
    if (license === null || !isAllowed(license)) {
      problems.push({
        name,
        version: entry.version ?? 'unknown',
        license,
      });
    }
  }
  return { checked, problems };
}

/** The names of the not-shipped packages whose marker text is found in the built app. */
export function shippedAnyway(root: string): string[] {
  const assets = join(root, 'dist', 'assets');
  if (!existsSync(assets)) {
    return [];
  }
  const found = new Set<string>();
  for (const file of readdirSync(assets)) {
    const text = readFileSync(join(assets, file), 'utf8');
    for (const [name, { marker }] of Object.entries(NOT_SHIPPED)) {
      if (text.includes(marker)) {
        found.add(name);
      }
    }
  }
  return [...found];
}

function main(): void {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const { checked, problems } = findProblems(root);
  const leaked = shippedAnyway(root);
  for (const name of leaked) {
    console.error(`${name} is listed as not shipped, but the built app in dist/ contains it.`);
  }
  if (problems.length > 0) {
    console.error(
      `${problems.length} of ${checked} shipped packages have a license that is not allowed:`,
    );
    for (const problem of problems) {
      console.error(
        `  ${problem.name}@${problem.version}: ${problem.license ?? 'no license declared'}`,
      );
    }
    console.error(
      'Replace the package, or add its license to ALLOWED_LICENSES in scripts/check-licenses.ts ' +
        'if it is compatible with MIT.',
    );
  }
  if (problems.length > 0 || leaked.length > 0) {
    process.exitCode = 1;
    return;
  }
  console.log(`All ${checked} shipped packages have an allowed license.`);
  for (const [name, { reason }] of Object.entries(NOT_SHIPPED)) {
    console.log(`Not shipped: ${name} (${reason}).`);
  }
  if (!existsSync(join(root, 'dist'))) {
    console.log(
      'There is no build in dist/ to check; run "npm run build" first for the full check.',
    );
  }
}

main();
