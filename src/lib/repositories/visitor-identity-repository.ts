/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type { VisitorIdentityRecord } from '@/lib/types/domain/visitor-identity';

import { repository } from './_internal/repository';
import { toRow, type Row } from './_internal/stored-rows';

import type { AssertExact } from './_internal/drift';

// Compile-time drift guard: fails `pnpm run typecheck` if the hand-written
// record diverges from the stored row.
type _VisitorIdentityDrift = AssertExact<VisitorIdentityRecord, Row<'visitorIdentity'>>;
const _visitorIdentityDrift: _VisitorIdentityDrift = true;

/**
 * Repository for anonymous visitors' identities.
 *
 * Composite-identity store for anonymous free-download visitors. Maps a
 * long-lived first-party `visitorId` cookie to a server-derived
 * fingerprint hash so the per-release rolling-window cap survives cookie
 * clears. Declared through `repository()` (ADR-0037), so every method's
 * failure leaves as a `DataError`.
 */
export const VisitorIdentityRepository = repository({
  /**
   * Look up an identity row by canonical `visitorId` (the cookie value).
   */
  findByVisitorId: async (visitorId: string): Promise<VisitorIdentityRecord | null> => {
    const stored = await dataModel('visitorIdentity').findOne({ visitorId }).lean();
    return stored && toRow('visitorIdentity', stored);
  },

  /**
   * Look up an identity row by `fingerprintHash`. Used when the cookie is
   * missing or invalid, to recover the visitor's prior identity.
   *
   * Returns the most recently seen row when multiple rows share a hash
   * (e.g., shared CGNAT prefixes).
   */
  findByFingerprintHash: async (fingerprintHash: string): Promise<VisitorIdentityRecord | null> => {
    const stored = await dataModel('visitorIdentity')
      .findOne({ fingerprintHash })
      .sort({ lastSeenAt: -1 })
      .lean();
    return stored && toRow('visitorIdentity', stored);
  },

  /**
   * Idempotent upsert that creates a new row for `visitorId` or updates the
   * `fingerprintHash` and `lastSeenAt` of an existing row. `firstSeenAt` is
   * preserved on update (append-only semantics).
   *
   * @param now - injectable clock for tests; defaults to `new Date()`
   */
  upsert: async (
    { visitorId, fingerprintHash }: { visitorId: string; fingerprintHash: string },
    now: Date = new Date()
  ): Promise<VisitorIdentityRecord> =>
    toRow(
      'visitorIdentity',
      await dataModel('visitorIdentity')
        .findOneAndUpdate(
          { visitorId },
          { $set: { fingerprintHash, lastSeenAt: now }, $setOnInsert: { firstSeenAt: now } },
          { upsert: true, returnDocument: 'after' }
        )
        .orFail()
        .lean()
    ),
});
