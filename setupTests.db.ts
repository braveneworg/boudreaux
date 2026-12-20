/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Setup for the `db-contract` vitest project (`pnpm run test:db`).
//
// Contract specs run the real repositories against a real MongoDB, so this
// file deliberately does NOT install the global `@/lib/prisma` mock from
// `setupTests.ts`. In its place is the one guard that keeps hard constraint 1
// (root AGENTS.md) intact: a spec may only ever reach the local Docker Mongo
// on localhost:27018. The guard refuses any other `DATABASE_URL` before a
// spec module loads.

import {
  closeContractDatabase,
  requireContractDatabaseUrl,
} from './src/test-utils/contract-db/contract-database';

requireContractDatabaseUrl();

// `src/lib/prisma.ts` imports `server-only`, which throws outside a Next.js
// server context. Neutralise it the way every unit spec does.
vi.mock('server-only', () => ({}));

// Vitest merges a project's `setupFiles` with the root's instead of replacing
// them, so `setupTests.ts` has already registered its inert `@/lib/prisma`
// Proxy by the time this file runs. Contract specs need the real client.
vi.doUnmock('@/lib/prisma');

// Registered before a spec's own `afterAll`, so it runs after it: the last
// clean-up of a file still has both connections.
afterAll(async () => {
  await closeContractDatabase();
  // Loaded here, not above: an import there would meet the mock just undone.
  const { disconnectLibrary } = await import('./src/test-utils/contract-db/data-library');
  await disconnectLibrary();
});
