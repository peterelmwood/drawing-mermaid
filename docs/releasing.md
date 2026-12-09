# Releasing to npm

The runnable app is published to npm as **`@peterelmwood/drawing-mermaid`**. Installing it gives a `drawing-mermaid` command that serves the built app on the user's own computer:

```powershell
npx @peterelmwood/drawing-mermaid
```

## What is published

`npm run package` builds the app and assembles the package in `build/package/`:

| Path                      | What it is                                                            |
| ------------------------- | --------------------------------------------------------------------- |
| `bin/`                    | The `drawing-mermaid` command, compiled from [`src/cli/`](../src/cli) |
| `dist/`                   | The built app that the command serves                                 |
| `package.json`            | The published manifest, written by `scripts/package-app.ts`           |
| `THIRD-PARTY-NOTICES.txt` | The licenses of the open-source packages bundled into the app         |
| `README.md`, `LICENSE`    | Copies of the repository's                                            |

The published package has no dependencies, because everything the app needs is already bundled into `dist/`. The repository's own `package.json` stays `private`, so the repository root cannot be published by mistake; only `build/package/` is ever published.

To look at exactly what would be uploaded, without uploading anything:

```powershell
npm run package
```

```powershell
npm publish ./build/package --dry-run
```

## The first release (once, by hand)

npm can only register a trusted publisher on a package that already exists, so the first version has to be published from your own machine with your npm account.

1. Sign in to npm as `peterelmwood`:

   ```powershell
   npm login
   ```

2. Assemble and publish. A scoped package is private unless told otherwise, and private packages need a paid npm plan, so the access is stated:

   ```powershell
   npm run package
   ```

   ```powershell
   npm publish ./build/package --access public
   ```

3. On npmjs.com, open the package's **Settings** and add a **trusted publisher** for GitHub Actions:

   | Field                | Value             |
   | -------------------- | ----------------- |
   | Organization or user | `peterelmwood`    |
   | Repository           | `drawing-mermaid` |
   | Workflow filename    | `publish.yml`     |
   | Environment name     | leave empty       |

   Allow it to publish with `npm publish`.

4. In the README, remove the note under "Install from npm" that says the package is not published yet.

From then on no token or password is needed: npm accepts a publish because it comes from that workflow in this repository.

## Every later release

1. In a pull request, raise `version` in `package.json` (and run `npm install` so `package-lock.json` follows). Merge it.
2. On GitHub, publish a **Release** whose tag is `v` followed by that version, for example `v0.2.0`, on `main`.
3. The [`Publish`](../.github/workflows/publish.yml) workflow runs the static checks, the type check and the tests, builds and assembles the package, checks the licenses, and publishes it. If the tag and the version in `package.json` differ, it stops before publishing.

A version number can be published only once. To fix a mistake, publish a new version; `npm deprecate` can mark the bad one.

## Things to keep in step

- The package name lives in `PUBLISHED_NAME` in [`scripts/package-app.ts`](../scripts/package-app.ts).
- The workflow's file name, `publish.yml`, is part of the trusted-publisher registration on npmjs.com. If the file is renamed, update the registration.
- Trusted publishing needs npm 11.5.1 or later; the workflow uses the npm that comes with Node 24.
