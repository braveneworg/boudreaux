/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// `pnpm run check:query-plans` runs under plain `tsx`, with no React Server
// condition, so a module in its import graph that imports `server-only`
// throws as the script starts. The targets import the repositories' filter
// fragments, whose neighbours mostly do import it (through `@/lib/mongoose`).
// The unit suite mocks `server-only` everywhere (`setupTests.ts`), which would
// hide that, so this spec loads the targets with the real package.
vi.unmock('server-only');

describe('scripts/query-plans/targets.ts', () => {
  it('loads as plain tsx loads it: nothing it imports imports server-only', async () => {
    const { TARGETS } = await import('./targets');

    expect(TARGETS.length).toBeGreaterThan(0);
  });
});
