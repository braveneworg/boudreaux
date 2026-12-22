/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';

import { SERVER_ONLY_MARKER } from '@fakefour/data-models';

import { findServerOnlyChunks } from './check-browser-bundle';

const CI_WORKFLOW = join(__dirname, '..', '.github', 'workflows', 'ci.yml');

let root = '';

const writeChunk = (relativePath: string, contents: string): void => {
  const target = join(root, relativePath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, contents);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'browser-bundle-'));
  writeChunk('chunks/app/page-1.js', 'console.log("a page");');
  writeChunk('css/app.css', `/* ${SERVER_ONLY_MARKER} in a stylesheet is no code */`);
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

describe('findServerOnlyChunks', () => {
  it('finds nothing in a bundle without the schemas package', () => {
    expect(findServerOnlyChunks(root)).toEqual([]);
  });

  it('names each script chunk the schemas package reached, at any depth', () => {
    writeChunk('chunks/42.js', `throw new TypeError("${SERVER_ONLY_MARKER}: "+e)`);
    writeChunk('chunks/app/(admin)/page-9.js', `x="${SERVER_ONLY_MARKER}"`);

    expect(findServerOnlyChunks(root)).toEqual(['chunks/42.js', 'chunks/app/(admin)/page-9.js']);
  });

  it('refuses to pass a directory that is not there', () => {
    expect(() => findServerOnlyChunks(join(root, 'missing'))).toThrow(/Build the app first/);
  });
});

describe('CI', () => {
  it('checks the browser bundle straight after the E2E build', () => {
    const runs = readFileSync(CI_WORKFLOW, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.startsWith('run: '));
    const build = runs.indexOf('run: pnpm exec next build --webpack');

    expect(runs.at(build + 1)).toBe(
      'run: pnpm exec tsx scripts/check-browser-bundle.ts .next/static'
    );
  });
});
