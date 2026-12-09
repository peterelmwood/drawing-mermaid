// Assembles the npm package of the runnable app in build/package/:
//
//   bin/      the `drawing-mermaid` command, compiled from src/cli/
//   dist/     the built app that the command serves
//   package.json, README.md, LICENSE, THIRD-PARTY-NOTICES.txt
//
// The published package has its own manifest, written here, because it differs from this
// repository's: it has a scoped name, a command, and no dependencies (everything the app
// needs is already bundled into dist/). The repository's own package.json stays private, so
// the repository root can never be published by mistake.
//
// Usage: npm run package   (builds the app first), then publish build/package.

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { NOT_SHIPPED, shippedPackages } from './check-licenses';

/** The name the package is published under on npm. */
export const PUBLISHED_NAME = '@peterelmwood/drawing-mermaid';

/** The source files of the command; each becomes a .js file of the same name in bin/. */
const CLI_SOURCES = ['main.ts', 'server.ts'];

const LICENSE_FILE_NAMES = [
  'LICENSE',
  'LICENSE.md',
  'LICENSE.txt',
  'license',
  'license.md',
  'LICENSE-MIT',
  'LICENCE',
  'LICENCE.md',
  'COPYING',
];

interface RootManifest {
  readonly version: string;
  readonly description: string;
  readonly license: string;
  readonly engines: Readonly<Record<string, string>>;
  readonly keywords?: readonly string[];
  readonly homepage?: string;
  readonly bugs?: unknown;
  readonly repository?: unknown;
}

function compileCli(root: string, out: string): void {
  mkdirSync(join(out, 'bin'), { recursive: true });
  for (const name of CLI_SOURCES) {
    const source = readFileSync(join(root, 'src', 'cli', name), 'utf8');
    // Types are checked by `npm run typecheck`; this only removes them.
    const { outputText } = ts.transpileModule(source, {
      fileName: name,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        verbatimModuleSyntax: true,
        newLine: ts.NewLineKind.LineFeed,
      },
    });
    writeFileSync(join(out, 'bin', name.replace(/\.ts$/, '.js')), outputText);
  }
}

function writeManifest(root: string, out: string): string {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as RootManifest;
  const published = {
    name: PUBLISHED_NAME,
    version: manifest.version,
    description: manifest.description,
    keywords: manifest.keywords,
    license: manifest.license,
    homepage: manifest.homepage,
    bugs: manifest.bugs,
    repository: manifest.repository,
    type: 'module',
    bin: { 'drawing-mermaid': 'bin/main.js' },
    files: ['bin', 'dist', 'THIRD-PARTY-NOTICES.txt'],
    engines: manifest.engines,
    publishConfig: { access: 'public' },
  };
  writeFileSync(join(out, 'package.json'), `${JSON.stringify(published, null, 2)}\n`);
  return manifest.version;
}

function licenseText(root: string, path: string): string | null {
  for (const name of LICENSE_FILE_NAMES) {
    const file = join(root, path, name);
    if (existsSync(file)) {
      return readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim();
    }
  }
  return null;
}

/** The notices of the packages bundled into the app, and how many have no license file. */
function writeNotices(root: string, out: string): { packages: number; withoutText: number } {
  const seen = new Set<string>();
  const sections: string[] = [];
  let withoutText = 0;
  const shipped = shippedPackages(root).sort(
    (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
  );
  for (const { name, version, path, license } of shipped) {
    const key = `${name}@${version}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const text = licenseText(root, path);
    if (text === null) {
      withoutText += 1;
    }
    sections.push(
      [
        '-'.repeat(78),
        key,
        `License: ${license ?? 'unknown'}`,
        '',
        text ?? '(This package does not include a license file; see the license named above.)',
      ].join('\n'),
    );
  }
  const header = [
    'Third-party notices',
    '',
    'The app in dist/ is built from the open-source packages listed below; parts of them',
    'are included in it. Each is used under the license shown.',
    '',
  ].join('\n');
  writeFileSync(join(out, 'THIRD-PARTY-NOTICES.txt'), `${header}\n${sections.join('\n\n')}\n`);
  return { packages: seen.size, withoutText };
}

function main(): void {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const out = join(root, 'build', 'package');
  if (!existsSync(join(root, 'dist', 'index.html'))) {
    console.error('There is no build in dist/; run "npm run build" first (or "npm run package").');
    process.exitCode = 1;
    return;
  }
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  cpSync(join(root, 'dist'), join(out, 'dist'), { recursive: true });
  compileCli(root, out);
  const version = writeManifest(root, out);
  cpSync(join(root, 'README.md'), join(out, 'README.md'));
  cpSync(join(root, 'LICENSE'), join(out, 'LICENSE'));
  const notices = writeNotices(root, out);

  console.log(`Assembled ${PUBLISHED_NAME}@${version} in build/package.`);
  console.log(
    `Third-party notices: ${notices.packages} packages` +
      (notices.withoutText > 0 ? `, ${notices.withoutText} without a license file` : '') +
      `. Not shipped: ${Object.keys(NOT_SHIPPED).join(', ')}.`,
  );
}

main();
