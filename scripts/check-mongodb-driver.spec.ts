/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFileSync } from 'node:fs';

/**
 * One copy of the MongoDB driver per project. Mongoose, better-auth's adapter
 * and our own code pass ObjectIds and errors to each other, and with two copies
 * an `instanceof` on one is false for the other. Mongoose allows only patch
 * releases of one minor version, so a wider range of ours installs a second.
 */
const LOCKFILES = ['pnpm-lock.yaml', 'stripe-webhook/pnpm-lock.yaml'];

/** Every version of the driver a lockfile installs. */
const driverVersions = (lockfile: string): string[] => [
  ...new Set([...lockfile.matchAll(/^ {2}mongodb@([\d.]+)/gm)].map(([, version]) => version ?? '')),
];

describe('the MongoDB driver', () => {
  it.each(LOCKFILES)('is installed once by %s', (path) => {
    expect(driverVersions(readFileSync(path, 'utf8'))).toHaveLength(1);
  });

  it('would be reported when a second version is installed', () => {
    expect(
      driverVersions('packages:\n\n  mongodb@7.10.1:\n\n  mongodb@7.9.1(kerberos@1):\n')
    ).toEqual(['7.10.1', '7.9.1']);
  });
});
