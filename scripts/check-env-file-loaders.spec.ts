/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import dotenv, { config } from 'dotenv';

import { lineOf, type RepositorySource } from '@/test-utils/repository-sources';

/**
 * A unit spec loads no env file.
 *
 * Every worktree holds copies of the main checkout's `.env*` files, and the
 * values in them are live (root `AGENTS.md`). The maintenance scripts call
 * `dotenv.config` as they are imported, so a spec that imports one would take
 * those values into its own process. `setupTests.ts` stands in for `dotenv`
 * in every spec file, and these cases keep that true:
 *
 * - what a module gets for `dotenv` is the stand-in, and it reads no file;
 * - no spec names `dotenv` but the ones listed, so none lifts the stand-in
 *   unseen;
 * - no source loads an env file in a way the stand-in does not cover.
 *
 * `vitest.config.spec.ts` holds the rest: every project runs `setupTests.ts`.
 *
 * The last two are searches of text, for a name as a whole word
 * (`docs/lessons/testing/a-search-for-a-call-misses-the-call-with-type-arguments.md`).
 * A comment that holds one of the names is found: reword it. They read every
 * source in the repository, the Lambda workspaces' too, though those run
 * under Vitest configs of their own. They do not find a name put together at
 * run time, a source in a folder whose name starts with a dot, a helper that
 * lifts the stand-in for the spec that imports it, a package that loads an
 * env file as it is imported, or a child process a spec starts.
 */

const REPO_ROOT = join(__dirname, '..');

/** This file, which names every loader it searches for. */
const THIS_SPEC = 'scripts/check-env-file-loaders.spec.ts';

/**
 * A source by its name. An env file's name starts with a dot and ends in none
 * of these, so none is ever opened.
 */
const SOURCE_FILE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const SPEC_FILE = /\.spec\.[jt]sx?$/;

/** Folders a tool fills (`.gitignore`): installed packages, builds, reports, database dumps. */
const NOT_SOURCE = new Set([
  'backups',
  'blob-report',
  'build',
  'coverage',
  'node_modules',
  'out',
  'playwright-report',
  'test-results',
]);

/** `dotenv` by name, which `setupTests.ts` stands in for: an import, a mock, a comment. */
const DOTENV = /\bdotenv\b/;

/**
 * What loads an env file and is not an import of `dotenv` itself, so the
 * stand-in does not replace it: a `require` of it, which Node answers and not
 * Vitest; a path inside the package (`dotenv/config` calls the real `config`
 * as it is imported); a package built on it (`dotenv-flow`); `dotenvx`;
 * Node's `process.loadEnvFile`; and Next's `loadEnvConfig` from `@next/env`.
 */
const UNCOVERED_LOADER =
  /\brequire\(\s*['"`]dotenv|\bdotenv[-/][\w./-]+|\bdotenvx\b|\bloadEnvFile\b|\bloadEnvConfig\b|@next\/env\b/g;

/**
 * The specs that name `dotenv`. A spec may bring a stand-in of its own, which
 * replaces the one in `setupTests.ts`. It may not lift it: `vi.unmock`,
 * `vi.doUnmock`, `vi.importActual`, `importOriginal` and `{ spy: true }` each
 * hand the spec the real `config`. Read a spec for those before listing it.
 */
const SPECS_WITH_THEIR_OWN_STAND_IN = ['scripts/s3-backup.spec.ts'];

/**
 * The path, from the repository's top level, of every source under a folder,
 * recursively. `''` is the top level. Nothing whose name starts with a dot is
 * entered or opened.
 */
const sourcePathsIn = (folder: string): string[] =>
  readdirSync(join(REPO_ROOT, folder), { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.') || NOT_SOURCE.has(entry.name)) return [];
    const path = folder === '' ? entry.name : `${folder}/${entry.name}`;
    if (entry.isDirectory()) return sourcePathsIn(path);
    return SOURCE_FILE.test(entry.name) ? [path] : [];
  });

/** Every source the scans read, specs included, but for this file. */
const everySource = (): RepositorySource[] =>
  sourcePathsIn('')
    .filter((path) => path !== THIS_SPEC)
    .map((path) => ({ path, source: readFileSync(join(REPO_ROOT, path), 'utf8') }));

/** Each place the sources hold a match of an uncovered loader, as `path:line: match`, in path order. */
const uncoveredLoadersIn = (sources: RepositorySource[]): string[] =>
  sources
    .flatMap(({ path, source }) =>
      [...source.matchAll(UNCOVERED_LOADER)].map(
        ({ 0: match, index }) => `${path}:${lineOf(source, index)}: ${match}`
      )
    )
    .sort();

/** The path of each source that names `dotenv`, in path order. */
const pathsNamingDotenv = (sources: RepositorySource[]): string[] =>
  sources
    .filter(({ source }) => DOTENV.test(source))
    .map(({ path }) => path)
    .sort();

describe('dotenv, in a unit spec', () => {
  /** A made-up env file: a made-up name and value, in a folder of this spec's own. */
  let folder = '';
  let path = '';

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'env-file-loaders-'));
    path = join(folder, 'made-up.env');
    writeFileSync(path, 'MADE_UP_NAME=made-up-value\n');
  });

  afterEach(() => {
    rmSync(folder, { force: true, recursive: true });
  });

  // A mock, so that a spec which imports a script inside a test can assert on
  // what the script asked of it.
  it('is a mock by either import, and loads nothing from the file it is pointed at', () => {
    const loaded: Record<string, string> = {};

    dotenv.config({ path, processEnv: loaded });
    config({ path, processEnv: loaded });

    expect({
      mocks: [dotenv.config, config].map((loader) => vi.isMockFunction(loader)),
      loaded,
    }).toEqual({ mocks: [true, true], loaded: {} });
  });
});

describe('how the scans read a source', () => {
  const SAMPLE: RepositorySource[] = Object.entries({
    'scripts/backup.ts': "import dotenv from 'dotenv';\n\ndotenv.config();",
    'scripts/backup.spec.ts': "import { run } from './backup';\n// dotenv is stood in for",
    'scripts/lifted.spec.ts': "vi.unmock('dotenv');",
    'scripts/actual.spec.ts': "await vi.importActual<typeof import('dotenv')>('dotenv');",
    'scripts/preload.ts': "import 'dotenv/config';",
    'scripts/built-in.ts': "process.loadEnvFile('.env.local');",
    'scripts/next.ts': "import { loadEnvConfig } from '@next/env';",
    'src/lib/config/environment.ts': 'export const { NODE_ENV } = process.env;',
    'scripts/successor.ts': "import { config } from '@dotenvx/dotenvx';",
    'scripts/required.ts': "const { config } = require('dotenv');",
    'scripts/wrapper.ts': "import 'dotenv-flow/config';",
  }).map(([path, source]) => ({ path, source }));

  it('find dotenv by name, in an import, a call that lifts a mock, or a comment', () => {
    expect(pathsNamingDotenv(SAMPLE)).toEqual([
      'scripts/actual.spec.ts',
      'scripts/backup.spec.ts',
      'scripts/backup.ts',
      'scripts/lifted.spec.ts',
      'scripts/preload.ts',
      'scripts/required.ts',
      'scripts/wrapper.ts',
    ]);
  });

  it('find each loader the stand-in does not cover, and pass over dotenv itself', () => {
    expect(uncoveredLoadersIn(SAMPLE)).toEqual([
      'scripts/built-in.ts:1: loadEnvFile',
      'scripts/next.ts:1: @next/env',
      'scripts/next.ts:1: loadEnvConfig',
      'scripts/preload.ts:1: dotenv/config',
      "scripts/required.ts:1: require('dotenv",
      'scripts/successor.ts:1: dotenvx',
      'scripts/successor.ts:1: dotenvx',
      'scripts/wrapper.ts:1: dotenv-flow/config',
    ]);
  });
});

describe('the repository’s sources', () => {
  const sources = everySource();
  const specs = sources.filter(({ path }) => SPEC_FILE.test(path));

  // A guard, not the rule: the scan reads a script in a folder of its own, a
  // spec, and the top level, where `setupTests.ts` is.
  it('are the tree the scans read', () => {
    expect(pathsNamingDotenv(sources)).toEqual(
      expect.arrayContaining(['scripts/s3-backup.spec.ts', 'scripts/seed/seed.ts', 'setupTests.ts'])
    );
  });

  it('name dotenv in no spec but the ones that bring a stand-in of their own', () => {
    expect(pathsNamingDotenv(specs)).toEqual(SPECS_WITH_THEIR_OWN_STAND_IN);
  });

  it('load an env file in no way the stand-in does not cover', () => {
    expect(uncoveredLoadersIn(sources)).toEqual([]);
  });
});
