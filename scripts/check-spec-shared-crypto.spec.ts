/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

// Each spec file gets its own globals, but `crypto` is one object of the
// worker underneath them all. A spec that assigns to one of its methods
// changes it for every spec file that worker runs next. See
// docs/lessons/testing/a-method-assigned-on-crypto-outlives-its-spec-file.md.

const SRC_DIR = join(__dirname, '..', 'src');
const ASSIGNS_A_CRYPTO_METHOD = /\bcrypto\.\w+\s*=(?!=)/;

const specPaths = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return specPaths(path);
    return /\.spec\.tsx?$/.test(entry.name) ? [path] : [];
  });

describe('the crypto object spec files share', () => {
  it('has no method a spec assigns to: a spy is restored, an assignment is not', () => {
    const assigning = specPaths(SRC_DIR)
      .filter((path) => ASSIGNS_A_CRYPTO_METHOD.test(readFileSync(path, 'utf8')))
      .map((path) => relative(SRC_DIR, path));

    expect(assigning).toEqual([]);
  });
});
