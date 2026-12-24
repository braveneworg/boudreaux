/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawnSync } from 'node:child_process';

// `vitest.config.ts` gives every unit project `UNIT_DATABASE_URL` and relies
// on Vitest laying a project's `env` over the environment the run inherits.
// No ordinary run exports a database address, so nothing there shows that the
// placeholder wins over one. This starts a unit run from an environment that
// does: a second Vitest, as a child process, which is why the spec runs under
// the `shell-scripts` project (CI, and `pnpm run test:shell`).

/** An address the placeholder is not, and that nothing answers on either. */
const EXPORTED_DATABASE_URL = 'mongodb://localhost:1/exported-by-the-shell';

/** The case of `vitest.config.spec.ts` that reads the address its own run is on. */
const ADDRESS_CASE = 'is what this spec, a unit spec, runs on';

/**
 * Runs `vitest.config.spec.ts` in a child Vitest whose environment exports
 * `EXPORTED_DATABASE_URL`, and returns the TAP line of {@link ADDRESS_CASE}:
 * `ok …` or `not ok …`, or nothing when no case has that title any more.
 */
const addressCaseUnderAnExportedAddress = (): string | undefined => {
  const { stdout } = spawnSync(
    process.execPath,
    ['node_modules/vitest/vitest.mjs', 'run', 'vitest.config.spec.ts', '--reporter=tap-flat'],
    {
      cwd: import.meta.dirname,
      encoding: 'utf8',
      // Not CI: the child is one plain file run, with no junit report to write.
      env: { ...process.env, CI: '', DATABASE_URL: EXPORTED_DATABASE_URL },
    }
  );
  return stdout.split('\n').find((line) => line.includes(` > ${ADDRESS_CASE} #`));
};

describe('vitest.config — a database address the shell exported', () => {
  it('does not reach a unit spec: the spec still runs on the placeholder', () => {
    expect(addressCaseUnderAnExportedAddress()).toMatch(/^ok \d+ - /);
  }, 60_000);
});
