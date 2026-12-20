/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/*
 * Fails when the schemas package (`packages/data-models`) has reached the
 * browser bundle (ADR-0036). Lint keeps its imports to the repositories and
 * the connection, which are server-only; this check reads what the build
 * actually shipped, so a path lint cannot see still fails CI.
 *
 * Usage, after `next build`: pnpm exec tsx scripts/check-browser-bundle.ts [.next/static]
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { SERVER_ONLY_MARKER } from '@fakefour/data-models';

const DEFAULT_DIRECTORY = '.next/static';
const SCRIPT_CHUNK = /\.m?js$/;

/**
 * The script chunks under `directory` that hold the schemas package, as
 * paths relative to it, sorted. Throws when `directory` is not there, so a
 * missing build never passes.
 */
export const findServerOnlyChunks = (directory: string): string[] => {
  if (!existsSync(directory)) {
    throw new Error(`${directory} is not there. Build the app first.`);
  }
  return readdirSync(directory, { encoding: 'utf8', recursive: true })
    .filter((path) => SCRIPT_CHUNK.test(path))
    .filter((path) => readFileSync(join(directory, path), 'utf8').includes(SERVER_ONLY_MARKER))
    .sort();
};

const main = (directory: string): void => {
  const chunks = findServerOnlyChunks(directory);
  if (chunks.length > 0) {
    console.error(
      `The schemas package reached the browser bundle in:\n${chunks.join('\n')}\n` +
        'Import it only from src/lib/repositories/** or src/lib/mongoose.ts.'
    );
    process.exitCode = 1;
    return;
  }
  console.info(`No browser chunk under ${directory} holds the schemas package.`);
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main(process.argv[2] ?? DEFAULT_DIRECTORY);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
