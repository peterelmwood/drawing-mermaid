#!/usr/bin/env node
// Entry point of the `drawing-mermaid` command in the published package. The packaging
// script (scripts/package-app.ts) compiles this file to bin/main.js, next to a copy of the
// built app in dist/ and the package's own package.json.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createAppServer, listen, parseArgs, USAGE } from './server.js';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const appRoot = fileURLToPath(new URL('../dist', import.meta.url));

function version(): string {
  const manifest = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
  ) as { version?: unknown };
  return typeof manifest.version === 'string' ? manifest.version : 'unknown';
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.kind === 'help') {
    console.log(USAGE);
    return;
  }
  if (options.kind === 'version') {
    console.log(version());
    return;
  }
  if (options.kind === 'error') {
    console.error(`${options.message}\n\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  if (!existsSync(new URL('../dist/index.html', import.meta.url))) {
    console.error(`The built app is missing from ${packageRoot}. Reinstall the package.`);
    process.exitCode = 1;
    return;
  }
  try {
    const port = await listen(createAppServer(appRoot), options.port);
    console.log(`drawing-mermaid is running at http://localhost:${port}/`);
    console.log('Press Ctrl+C to stop.');
  } catch (error) {
    const inUse = (error as NodeJS.ErrnoException).code === 'EADDRINUSE';
    console.error(
      inUse && options.port !== null
        ? `Port ${options.port} is already in use. Choose another with --port.`
        : `Could not start the server: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}

void main();
