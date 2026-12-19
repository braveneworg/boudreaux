/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { sourcePaths } from './repository-sources';

import type { RepositorySource } from './repository-sources';

const SRC_DIR = join(__dirname, '..');

/** One source file: its path from `src`, and its text. */
export type AppSource = RepositorySource;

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
