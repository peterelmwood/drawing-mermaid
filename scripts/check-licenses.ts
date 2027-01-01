// Checks that every dependency that ships with the app (the production dependencies and
// everything they depend on) has a license that is compatible with this project's MIT
// license (research R9). Development tools are not shipped and are not checked.
//
// Usage: bun run licenses

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import ts from 'typescript';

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

type Requirements = Readonly<Record<string, string>>;

/** What a package in bun.lock needs, next to its name and version. */
interface LockRequirements {
  readonly dependencies?: Requirements;
  readonly optionalDependencies?: Requirements;
  readonly peerDependencies?: Requirements;
}

/** The parts of bun.lock this check reads. */
interface Lockfile {
  readonly workspaces: Readonly<Record<string, LockRequirements>>;
  /**
   * Each package by the place it is installed: "name", or "parent/name" for a copy that only
   * the parent uses. The value starts with "name@version"; one later item is an object that
   * says what the package needs.
   */
  readonly packages: Readonly<Record<string, readonly [string, ...unknown[]]>>;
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

/** The license a package declares in its manifest or, failing that, its license file. */
function declaredLicense(root: string, path: string): string | null {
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

export interface ShippedPackage {
  readonly name: string;
  readonly version: string;
  /** Where the package is installed, relative to the project root. */
  readonly path: string;
  readonly license: string | null;
}

/** Reads bun.lock, which is JSON with trailing commas. */
function readLockfile(root: string): Lockfile {
  const path = join(root, 'bun.lock');
  const parsed: { config?: unknown; error?: ts.Diagnostic } = ts.parseConfigFileTextToJson(
    path,
    readFileSync(path, 'utf8'),
  );
  if (parsed.error !== undefined) {
    throw new Error(
      `bun.lock cannot be read: ${ts.flattenDiagnosticMessageText(parsed.error.messageText, ' ')}`,
    );
  }
  return parsed.config as Lockfile;
}

/** The names a package needs to run; its development dependencies are not among them. */
function requiredNames(entry: LockRequirements): string[] {
  return Object.keys({
    ...entry.dependencies,
    ...entry.optionalDependencies,
    ...entry.peerDependencies,
  });
}

/** The package names in a lockfile key: "@a/b/c" is "@a/b", then "c". */
function keyNames(key: string): string[] {
  return key.match(/@[^/]+\/[^/]+|[^/]+/g) ?? [];
}

/** The lockfile key a dependency resolves to: the nearest copy, as Node looks it up. */
function resolveKey(lock: Lockfile, from: string, name: string): string | null {
  const parents = keyNames(from);
  for (let depth = parents.length; depth >= 0; depth -= 1) {
    const key = [...parents.slice(0, depth), name].join('/');
    if (key in lock.packages) {
      return key;
    }
  }
  return null;
}

/** Every package that ships with the app, in the order of the lockfile. */
export function shippedPackages(root: string): ShippedPackage[] {
  const lock = readLockfile(root);
  // Follow the production dependencies down; what is never reached is development-only.
  const reached = new Set<string>();
  const visit = (from: string, entry: LockRequirements): void => {
    for (const name of requiredNames(entry)) {
      const key = resolveKey(lock, from, name);
      if (key === null && entry.dependencies?.[name] !== undefined) {
        throw new Error(
          `bun.lock has no entry for ${name}, which ${from || 'this project'} needs.`,
        );
      }
      // An optional package or peer that is not installed has no entry, and does not ship.
      if (key === null || reached.has(key)) {
        continue;
      }
      reached.add(key);
      const needs = lock.packages[key]?.find((item) => typeof item === 'object' && item !== null);
      visit(key, needs ?? {});
    }
  };
  visit('', lock.workspaces[''] ?? {});

  const shipped: ShippedPackage[] = [];
  for (const [key, [id]] of Object.entries(lock.packages)) {
    const name = keyNames(key).at(-1) ?? key;
    if (!reached.has(key) || name in NOT_SHIPPED) {
      continue;
    }
    const path = keyNames(key)
      .map((part) => `node_modules/${part}`)
      .join('/');
    shipped.push({
      name,
      version: id.slice(id.lastIndexOf('@') + 1),
      path,
      license: declaredLicense(root, path),
    });
  }
  return shipped;
}

/** Every shipped package whose license is missing or not allowed. */
export function findProblems(root: string): { checked: number; problems: LicenseProblem[] } {
  const shipped = shippedPackages(root);
  const problems = shipped
    .filter(({ license }) => license === null || !isAllowed(license))
    .map(({ name, version, license }) => ({ name, version, license }));
  return { checked: shipped.length, problems };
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
      'There is no build in dist/ to check; run "bun run build" first for the full check.',
    );
  }
}

// Run the check only when this file is the script being run, so that other scripts can
// import its functions.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
