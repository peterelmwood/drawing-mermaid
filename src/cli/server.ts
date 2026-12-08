// The local web server behind the `drawing-mermaid` command of the published package. It
// serves the built app (a folder of static files) to this computer only, and uses nothing
// outside Node's standard library, so the package installs without dependencies.

import { readFile } from 'node:fs/promises';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';

/** The port tried first when none is given. */
export const DEFAULT_PORT = 4321;

/** The only address the server listens on: this computer, not the network. */
export const HOST = '127.0.0.1';

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

export type CliOptions =
  | { readonly kind: 'serve'; readonly port: number | null }
  | { readonly kind: 'help' }
  | { readonly kind: 'version' }
  | { readonly kind: 'error'; readonly message: string };

export const USAGE = [
  'Usage: drawing-mermaid [--port <number>]',
  '',
  'Serves the drawing-mermaid app on this computer and prints its address.',
  '',
  'Options:',
  `  --port <number>  Port to listen on (1 to 65535). Default: ${DEFAULT_PORT}, or a free`,
  '                   port when that one is in use.',
  '  --version        Print the version and exit.',
  '  --help           Print this help and exit.',
].join('\n');

/** Reads the command line (without the node and script entries). */
export function parseArgs(args: readonly string[]): CliOptions {
  let port: number | null = null;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (arg === '--help' || arg === '-h') {
      return { kind: 'help' };
    }
    if (arg === '--version' || arg === '-v') {
      return { kind: 'version' };
    }
    const inline = /^--port=(.*)$/.exec(arg);
    if (arg === '--port' || arg === '-p' || inline !== null) {
      const text = inline === null ? args[(index += 1)] : inline[1];
      const value = text !== undefined && /^\d+$/.test(text) ? Number(text) : Number.NaN;
      if (!Number.isInteger(value) || value < 1 || value > 65_535) {
        return { kind: 'error', message: '--port needs a whole number from 1 to 65535.' };
      }
      port = value;
      continue;
    }
    return { kind: 'error', message: `Unknown option: ${arg}` };
  }
  return { kind: 'serve', port };
}

/** The media type a file is served with, from its extension. */
export function contentType(path: string): string {
  return CONTENT_TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * The file a request path refers to inside `root`, or null when the path is malformed or
 * would leave `root`. A path that ends in a slash refers to that folder's index.html.
 */
export function resolveFile(root: string, requestUrl: string): string | null {
  let path: string;
  try {
    path = decodeURIComponent(new URL(requestUrl, 'http://localhost').pathname);
  } catch {
    return null;
  }
  if (path.includes('\0') || path.includes('\\')) {
    return null;
  }
  const base = resolve(root);
  const file = resolve(base, `.${path.endsWith('/') ? `${path}index.html` : path}`);
  return file.startsWith(base + sep) ? file : null;
}

function send(
  response: ServerResponse,
  status: number,
  headers: Record<string, string>,
  body: string | Buffer | null,
): void {
  response.writeHead(status, { 'X-Content-Type-Options': 'nosniff', ...headers });
  response.end(body ?? undefined);
}

function sendText(response: ServerResponse, status: number, text: string): void {
  send(response, status, { 'Content-Type': 'text/plain; charset=utf-8' }, text);
}

/** A server that answers GET and HEAD requests with the files under `root`. */
export function createAppServer(root: string): Server {
  return createServer((request, response) => {
    const headOnly = request.method === 'HEAD';
    if (request.method !== 'GET' && !headOnly) {
      send(
        response,
        405,
        { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' },
        null,
      );
      return;
    }
    const file = resolveFile(root, request.url ?? '/');
    if (file === null) {
      sendText(response, 400, 'Bad request');
      return;
    }
    readFile(file).then(
      (body) => {
        const headers = {
          'Content-Type': contentType(file),
          'Content-Length': String(body.byteLength),
          // Built assets carry a hash of their content in their name; the page does not.
          'Cache-Control': file.includes(`${sep}assets${sep}`)
            ? 'public, max-age=31536000, immutable'
            : 'no-cache',
        };
        send(response, 200, headers, headOnly ? null : body);
      },
      () => {
        sendText(response, 404, 'Not found');
      },
    );
  });
}

function listenOn(server: Server, port: number): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const failed = (error: Error): void => {
      reject(error);
    };
    server.once('error', failed);
    server.listen(port, HOST, () => {
      server.off('error', failed);
      const address = server.address();
      resolvePort(typeof address === 'object' && address !== null ? address.port : port);
    });
  });
}

function isPortInUse(error: unknown): boolean {
  return error instanceof Error && (error as NodeJS.ErrnoException).code === 'EADDRINUSE';
}

/**
 * Starts listening and returns the port in use. Without a requested port, the default one
 * is tried first and any free port is used when the default is taken; a requested port
 * that is taken is an error, because the caller asked for that one.
 */
export async function listen(server: Server, requested: number | null): Promise<number> {
  if (requested !== null) {
    return listenOn(server, requested);
  }
  try {
    return await listenOn(server, DEFAULT_PORT);
  } catch (error) {
    if (!isPortInUse(error)) {
      throw error;
    }
    return listenOn(server, 0);
  }
}
