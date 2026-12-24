/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import dotenv, { config } from 'dotenv';

import { lineOf } from '../src/test-utils/repository-sources';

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
 * A comment that holds one of the names is found: reword it. They do not
 * find a name put together at run time, a source outside `SOURCE_FOLDERS`
 * and the top level, a helper that lifts the stand-in for the spec that
 * imports it, a package that loads an env file as it is imported, or a child
 * process a spec starts.
 */

const REPO_ROOT = join(__dirname, '..');

/** This file, which names every loader it searches for. */
const THIS_SPEC = 'scripts/check-env-file-loaders.spec.ts';

/** The folders a unit spec, or a module one imports, is in. The top level's own files are read too. */
const SOURCE_FOLDERS = [
  '__mocks__',
  'e2e',
  'lint',
  'nginx',
  'observability',
  'packages',
  'scripts',
  'src',
];

/** A source by its name. An env file's name ends in none of these, so none is ever opened. */
const SOURCE_FILE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const SPEC_FILE = /\.spec\.[jt]sx?$/;

/** Folders a tool fills: installed packages, and what a Playwright run leaves. */
const NOT_SOURCE = new Set(['node_modules', 'playwright-report', 'test-results']);

/** `dotenv` by name, which `setupTests.ts` stands in for: an import, a mock, a comment. */
const DOTENV = /\bdotenv\b/;

/**
 * What loads an env file without importing `dotenv` itself, so the stand-in
 * does not replace it: a path inside the package (`dotenv/config` calls the
 * real `config` as it is imported), `dotenvx`, Node's `process.loadEnvFile`,
 * and Next's `loadEnvConfig` from `@next/env`.
 */
const UNCOVERED_LOADER =
  /\bdotenv\/[\w./-]+|\bdotenvx\b|\bloadEnvFile\b|\bloadEnvConfig\b|@next\/env\b/g;

/**
 * The specs that name `dotenv`. A spec may bring a stand-in of its own, which
 * replaces the one in `setupTests.ts`. It may not lift it: `vi.unmock`,
 * `vi.doUnmock`, `vi.importActual`, `importOriginal` and `{ spy: true }` each
 * hand the spec the real `config`. Read a spec for those before listing it.
 */
const SPECS_WITH_THEIR_OWN_STAND_IN = ['scripts/s3-backup.spec.ts'];

/** One source: its path from the repository's top level, and its text. */
interface Source {
  path: string;
  source: string;
}

/** The path of every source under a folder, recursively. `''` is the top level, not recursed. */
const sourcePathsIn = (folder: string): string[] =>
  readdirSync(join(REPO_ROOT, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = folder === '' ? entry.name : `${folder}/${entry.name}`;
    if (entry.isDirectory()) {
      return folder === '' || NOT_SOURCE.has(entry.name) ? [] : sourcePathsIn(path);
    }
    return SOURCE_FILE.test(entry.name) ? [path] : [];
  });

/** Every source the scans read, specs included, but for this file. */
const repositorySources = (): Source[] =>
  ['', ...SOURCE_FOLDERS]
    .flatMap(sourcePathsIn)
    .filter((path) => path !== THIS_SPEC)
    .map((path) => ({ path, source: readFileSync(join(REPO_ROOT, path), 'utf8') }));

/** Each place the sources hold a match, as `path:line: match`, in path order. */
const namingsOf = (pattern: RegExp, sources: Source[]): string[] =>
  sources
    .flatMap(({ path, source }) =>
      [...source.matchAll(pattern)].map(
        ({ 0: match, index }) => `${path}:${lineOf(source, index)}: ${match}`
      )
    )
    .sort();

/** The sources that hold a match, in path order. */
const namersOf = (pattern: RegExp, sources: Source[]): string[] =>
  sources
    .filter(({ source }) => source.search(pattern) !== -1)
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

  // A mock, so that a spec can still assert on what a script asked of it.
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
  const SAMPLE: Source[] = Object.entries({
    'scripts/backup.ts': "import dotenv from 'dotenv';\n\ndotenv.config();",
    'scripts/backup.spec.ts': "import { run } from './backup';\n// dotenv is stood in for",
    'scripts/lifted.spec.ts': "vi.unmock('dotenv');",
    'scripts/actual.spec.ts': "await vi.importActual<typeof import('dotenv')>('dotenv');",
    'scripts/preload.ts': "import 'dotenv/config';",
    'scripts/built-in.ts': "process.loadEnvFile('.env.local');",
    'scripts/next.ts': "import { loadEnvConfig } from '@next/env';",
    'src/lib/config/environment.ts': 'export const { NODE_ENV } = process.env;',
    'scripts/successor.ts': "import { config } from '@dotenvx/dotenvx';",
  }).map(([path, source]) => ({ path, source }));

  it('find dotenv by name, in an import, a call that lifts a mock, or a comment', () => {
    expect(namersOf(DOTENV, SAMPLE)).toEqual([
      'scripts/actual.spec.ts',
      'scripts/backup.spec.ts',
      'scripts/backup.ts',
      'scripts/lifted.spec.ts',
      'scripts/preload.ts',
    ]);
  });

  it('find each loader the stand-in does not cover, and pass over dotenv itself', () => {
    expect(namingsOf(UNCOVERED_LOADER, SAMPLE)).toEqual([
      'scripts/built-in.ts:1: loadEnvFile',
      'scripts/next.ts:1: @next/env',
      'scripts/next.ts:1: loadEnvConfig',
      'scripts/preload.ts:1: dotenv/config',
      'scripts/successor.ts:1: dotenvx',
      'scripts/successor.ts:1: dotenvx',
    ]);
  });
});

describe('the sources a unit spec can reach', () => {
  const sources = repositorySources();
  const specs = sources.filter(({ path }) => SPEC_FILE.test(path));

  // A guard, not the rule: the scan reads a script in a folder of its own, a
  // spec, and the top level, where `setupTests.ts` is.
  it('are the tree the scans read', () => {
    expect(namersOf(DOTENV, sources)).toEqual(
      expect.arrayContaining(['scripts/s3-backup.spec.ts', 'scripts/seed/seed.ts', 'setupTests.ts'])
    );
  });

  it('name dotenv in no spec but the ones that bring a stand-in of their own', () => {
    expect(namersOf(DOTENV, specs)).toEqual(SPECS_WITH_THEIR_OWN_STAND_IN);
  });

  it('load an env file in no way the stand-in does not cover', () => {
    expect(namingsOf(UNCOVERED_LOADER, sources)).toEqual([]);
  });
});
