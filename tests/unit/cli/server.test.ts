import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  contentType,
  createAppServer,
  DEFAULT_PORT,
  HOST,
  listen,
  parseArgs,
  resolveFile,
  USAGE,
} from '../../../src/cli/server';

describe('parseArgs', () => {
  it('serves on the default port when no option is given', () => {
    expect(parseArgs([])).toEqual({ kind: 'serve', port: null });
  });

  it.each([
    [['--port', '8080'], 8080],
    [['-p', '1'], 1],
    [['--port=65535'], 65_535],
  ])('reads the port from %j', (args, port) => {
    expect(parseArgs(args)).toEqual({ kind: 'serve', port });
  });

  it.each([
    [['--port']],
    [['--port', '0']],
    [['--port', '65536']],
    [['--port', '80.5']],
    [['--port', '-1']],
    [['--port', 'abc']],
    [['--port=']],
    [['--port', '1e3']],
  ])('rejects the port in %j', (args) => {
    expect(parseArgs(args)).toEqual({
      kind: 'error',
      message: '--port needs a whole number from 1 to 65535.',
    });
  });

  it('uses the last port when it is given twice', () => {
    expect(parseArgs(['--port', '3000', '--port=4000'])).toEqual({ kind: 'serve', port: 4000 });
  });

  it.each([['--help'], ['-h']])('asks for help with %s', (flag) => {
    expect(parseArgs([flag])).toEqual({ kind: 'help' });
    expect(parseArgs(['--port', '3000', flag])).toEqual({ kind: 'help' });
  });

  it.each([['--version'], ['-v']])('asks for the version with %s', (flag) => {
    expect(parseArgs([flag])).toEqual({ kind: 'version' });
  });

  it('names an option it does not know', () => {
    expect(parseArgs(['--open'])).toEqual({ kind: 'error', message: 'Unknown option: --open' });
    expect(parseArgs(['3000'])).toEqual({ kind: 'error', message: 'Unknown option: 3000' });
  });

  it('describes every option in the usage text', () => {
    expect(USAGE).toContain('--port <number>');
    expect(USAGE).toContain('--version');
    expect(USAGE).toContain('--help');
    expect(USAGE).toContain(String(DEFAULT_PORT));
  });
});

describe('contentType', () => {
  it.each([
    ['index.html', 'text/html; charset=utf-8'],
    ['assets/index-abc.js', 'text/javascript; charset=utf-8'],
    ['assets/index-abc.CSS', 'text/css; charset=utf-8'],
    ['picture.svg', 'image/svg+xml'],
    ['data.json', 'application/json; charset=utf-8'],
  ])('knows the type of %s', (path, type) => {
    expect(contentType(path)).toBe(type);
  });

  it('falls back to a download type for a file it does not know', () => {
    expect(contentType('archive.zip')).toBe('application/octet-stream');
    expect(contentType('no-extension')).toBe('application/octet-stream');
  });
});

describe('resolveFile', () => {
  const root = join(tmpdir(), 'drawing-mermaid-root');

  it('maps the site root and folders to their index.html', () => {
    expect(resolveFile(root, '/')).toBe(join(root, 'index.html'));
    expect(resolveFile(root, '/docs/')).toBe(join(root, 'docs', 'index.html'));
  });

  it('maps a path to the file of that name, ignoring the query', () => {
    expect(resolveFile(root, '/assets/app.js?v=1')).toBe(join(root, 'assets', 'app.js'));
    expect(resolveFile(root, '/a%20b.txt')).toBe(join(root, 'a b.txt'));
  });

  it('keeps dot segments inside the root', () => {
    expect(resolveFile(root, '/../../etc/passwd')).toBe(join(root, 'etc', 'passwd'));
    expect(resolveFile(root, '/assets/../index.html')).toBe(join(root, 'index.html'));
  });

  it.each([
    ['/..%2f..%2fsecret.txt'],
    ['/%2e%2e%2fsecret.txt'],
    ['/..%5csecret.txt'],
    ['/file%00.txt'],
    ['/%E0%A4%A'],
  ])('refuses %s', (url) => {
    expect(resolveFile(root, url)).toBeNull();
  });

  it('serves the index for a path that comes back to the root folder', () => {
    expect(resolveFile(root, '/.')).toBe(join(root, 'index.html'));
    expect(resolveFile(root, '/assets/..%2f')).toBe(join(root, 'index.html'));
  });

  it('accepts a root written with a trailing separator', () => {
    expect(resolveFile(`${root}${sep}`, '/x')).toBe(join(root, 'x'));
  });
});

describe('createAppServer', () => {
  let root: string;
  let server: Server;
  let origin: string;

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'drawing-mermaid-'));
    mkdirSync(join(root, 'assets'));
    writeFileSync(join(root, 'index.html'), '<!doctype html><title>app</title>');
    writeFileSync(join(root, 'assets', 'app-123.js'), 'export const answer = 42;');
    writeFileSync(join(root, '..', 'drawing-mermaid-outside.txt'), 'outside');
    server = createAppServer(root);
    const port = await listen(server, null);
    origin = `http://${HOST}:${port}`;
  });

  afterAll(async () => {
    await new Promise((done) => server.close(done));
    rmSync(root, { recursive: true, force: true });
    rmSync(join(root, '..', 'drawing-mermaid-outside.txt'), { force: true });
  });

  it('serves the page at the root, not cached', async () => {
    const response = await fetch(`${origin}/`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-cache');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await response.text()).toBe('<!doctype html><title>app</title>');
  });

  it('serves a built asset with its type and length, cached for good', async () => {
    const response = await fetch(`${origin}/assets/app-123.js`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(response.headers.get('content-length')).toBe('25');
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(await response.text()).toBe('export const answer = 42;');
  });

  it('answers a HEAD request with the headers and no body', async () => {
    const response = await fetch(`${origin}/index.html`, { method: 'HEAD' });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-length')).toBe('33');
    expect(await response.text()).toBe('');
  });

  it('answers 404 for a file that is not there, and for a folder', async () => {
    for (const path of ['/missing.js', '/assets']) {
      const response = await fetch(`${origin}${path}`);
      expect(response.status).toBe(404);
      expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
      expect(await response.text()).toBe('Not found');
    }
  });

  it('does not serve a file outside the app folder', async () => {
    const response = await fetch(`${origin}/..%2fdrawing-mermaid-outside.txt`);
    expect(response.status).toBe(400);
    expect(await response.text()).toBe('Bad request');
  });

  it('refuses methods that change things', async () => {
    const response = await fetch(`${origin}/index.html`, { method: 'POST', body: 'x' });
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET, HEAD');
  });
});

describe('listen', () => {
  const servers: Server[] = [];

  function tracked(server: Server): Server {
    servers.push(server);
    return server;
  }

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (server) =>
          new Promise((done) => {
            // The callback also runs, with an error, for a server that never listened.
            server.close(() => {
              done(null);
            });
          }),
      ),
    );
  });

  it('listens on the requested port, on this computer only', async () => {
    const probe = tracked(createServer());
    const port = await new Promise<number>((resolvePort) => {
      probe.listen(0, HOST, () => {
        resolvePort((probe.address() as { port: number }).port);
      });
    });
    await new Promise((done) => probe.close(done));

    const server = tracked(createAppServer(tmpdir()));
    expect(await listen(server, port)).toBe(port);
    expect(server.address()).toMatchObject({ address: HOST, port });
  });

  it('fails when the requested port is taken', async () => {
    const first = tracked(createAppServer(tmpdir()));
    const port = await listen(first, null);
    await expect(listen(tracked(createAppServer(tmpdir())), port)).rejects.toMatchObject({
      code: 'EADDRINUSE',
    });
  });

  it('moves to a free port when the default one is taken', async () => {
    const holder = tracked(createServer());
    const held = await new Promise<boolean>((resolveHeld) => {
      holder.once('error', () => {
        resolveHeld(false);
      });
      holder.listen(DEFAULT_PORT, HOST, () => {
        resolveHeld(true);
      });
    });
    // Whether this test or another program holds the default port, it is taken now.
    expect(typeof held).toBe('boolean');
    const server = tracked(createAppServer(tmpdir()));
    const port = await listen(server, null);
    expect(port).not.toBe(DEFAULT_PORT);
    expect(server.address()).toMatchObject({ address: HOST, port });
  });
});
