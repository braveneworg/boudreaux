/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** `src/lib/repositories`, the only layer that loads relations from Prisma. */
export const REPOSITORIES_DIR = join(__dirname, '..', 'lib', 'repositories');

/** One repository source file: its path relative to the repositories directory, and its text. */
export interface RepositorySource {
  path: string;
  source: string;
}

/**
 * The path of every non-spec source under a directory, recursively.
 *
 * @param extension - What a source's name ends in; `.ts` unless told otherwise.
 */
export const sourcePaths = (dir: string, extension = /\.ts$/): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourcePaths(path, extension);
    return extension.test(entry.name) && !entry.name.includes('.spec.') ? [path] : [];
  });

/**
 * Every non-spec TypeScript source under `src/lib/repositories`, recursively,
 * for specs that scan the repositories for a load written outside the seam
 * every such load must be built from (`orderedCredits`, `playableFormats`).
 */
export const repositorySources = (): RepositorySource[] =>
  sourcePaths(REPOSITORIES_DIR).map((path) => ({
    path: path.replace(REPOSITORIES_DIR, ''),
    source: readFileSync(path, 'utf8'),
  }));

/** An import of the Prisma client or its types. */
const PRISMA_IMPORT = /from '(?:@\/lib\/prisma|@prisma\/client)'/;

/**
 * The repository sources that query through Prisma, where a relation load is
 * written as a key of the query's arguments. A module on Mongoose names
 * those keys only on the result it assembles; its loads go through the
 * loaders of `_internal/release-graph.ts`, whose specs pin the same rules
 * (ADR-0036).
 */
export const prismaRepositorySources = (): RepositorySource[] =>
  repositorySources().filter(({ source }) => PRISMA_IMPORT.test(source));

/** The 1-based line a match index falls on. */
export const lineOf = (source: string, index: number | undefined): number =>
  source.slice(0, index).split('\n').length;
