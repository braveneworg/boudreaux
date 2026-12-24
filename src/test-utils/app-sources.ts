/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { lineOf, sourcePaths } from './repository-sources';

import type { RepositorySource } from './repository-sources';

const SRC_DIR = join(__dirname, '..');

/** One source file: its path from `src`, and its text. */
export type AppSource = RepositorySource;

/** A quoted path, in any of the three quotes: what an import of any kind names. */
const QUOTED_PATH = /(['"`])([^'"`\s]*\/[^'"`\s]*)\1/g;

/** The module a path names: its last part, without an extension. */
export const moduleNamed = (path: string): string =>
  (path.split('/').at(-1) ?? '').replace(/\.[jt]sx?$/, '');

/** A module a source names, and the line it names it on. */
export interface ModuleNaming {
  module: string;
  line: number;
}

/**
 * Each place a source names a module in a quoted path, whatever comes
 * before the file name: an alias, a relative path, an extension. For scans
 * that search for an import by the file it names and not by one spelling
 * of its path. A path put together at run time is not found; a comment
 * that quotes one is.
 */
export const moduleNamingsOf = (source: string): ModuleNaming[] =>
  [...source.matchAll(QUOTED_PATH)].map(({ 2: path = '', index }) => ({
    module: moduleNamed(path),
    line: lineOf(source, index),
  }));

/**
 * Every non-spec TypeScript source under `src`, recursively, for specs that
 * scan the app for code written outside the one module it must go through
 * (`boardActionCalls`). For the repositories alone, use `repositorySources`.
 */
export const appSources = (): AppSource[] =>
  sourcePaths(SRC_DIR, /\.tsx?$/).map((path) => ({
    path: path.replace(`${SRC_DIR}/`, ''),
    source: readFileSync(path, 'utf8'),
  }));
