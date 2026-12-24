# A script that loads env files as it is imported loads them into its spec

Ten scripts under `scripts/` call `dotenv.config({ path: '.env.local' })`
and `dotenv.config()` at the top of the module, so that
`pnpm exec tsx scripts/<name>.ts` finds its settings. A spec that imports
one of them, to test a function it exports, runs those two lines as well.
Every worktree holds copies of the main checkout's `.env*` files, and their
values are live (root `AGENTS.md`).

On 2026-12-24 a builder saw that four unit specs did this with nothing
standing in for `dotenv`: `scripts/list-callback-exposure.spec.ts`,
`mongo-backup.spec.ts`, `s3-apply-cache-headers.spec.ts` and
`upload-images.spec.ts`. So did one contract spec,
`scripts/list-callback-exposure.contract.spec.ts`. Only
`scripts/s3-backup.spec.ts` had a `vi.mock('dotenv', ...)`. In a checkout
that has env files, each of the five loaded them into its own process on
every run. Nothing failed and nothing was printed, so no gate showed it.

`setupTests.ts` now stands in for `dotenv` in every spec file of every
project. `scripts/check-env-file-loaders.spec.ts` keeps it there, and
`vitest.config.spec.ts` checks that every project runs that setup file.

## How the list was made

Running the specs with the real `dotenv` and looking at `process.env`
would have loaded the live values to find out whether they load. The list
was made twice without that, and the two agreed:

- from the import paths: every spec that reaches a module that calls
  `dotenv.config`, and whether the spec has a stand-in of its own;
- from one full run with a stand-in that wrote down the spec file it was
  called in and loaded nothing.

That the stand-in holds in each project and pool was shown with a made-up
file in the system's temp folder: `dotenv.config({ path, processEnv: {} })`
fills the object it is given and leaves `process.env` alone, so the real
loader can be watched without an env file or the environment being
touched.

## Rules

- Never find out whether code loads an env file by letting it. Read the
  import graph, or run with a stand-in that records the call. Point the
  real loader only at a made-up file outside the tree.
- A spec never lifts the stand-in: no `vi.unmock`, `vi.doUnmock`,
  `vi.importActual` or `importOriginal` of `dotenv`, and no
  `{ spy: true }`. To assert that a script asked for its env files,
  import the script inside the test and read the stand-in's calls
  ([the calls made as a spec file loads are gone by then](clearmocks-empties-the-calls-a-module-made-as-it-was-imported.md)).
- The stand-in replaces an import of the module `dotenv` and nothing else.
  `require('dotenv')`, `import 'dotenv/config'`, a package built on it,
  `process.loadEnvFile` and `@next/env` load for real: a probe on a made-up
  file showed it for the first two. The scan fails on a source that names
  one. A script that needs one of them gets a stand-in for it in
  `setupTests.ts` in the same change.
- The scan pins the specs that name `dotenv`, a comment included. The case
  added to `vitest.config.spec.ts` named it in a comment and failed the
  scan on its first run: say "the stand-in" there.

## What this does not cover

Vite reads `.env` and `.env.local` itself, in the Vitest main process, on
every run (`loadEnv`). It passes on only the names that start with
`VITE_`, and sets `VITE_USER_NODE_ENV`, `BROWSER` and `BROWSER_ARGS` from
the files' own. A preload hook that notes file names, and nothing else, showed
the two reads there and none in a worker. `envDir: false` in
`vitest.config.ts` would stop the read; it is not set.

See [worktrees carry real env files](worktree-env-files-need-pinned-env-in-specs.md).
