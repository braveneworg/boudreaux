/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type { DownloadSubject } from '@/types/download-subject';

import { runQuery } from './_internal/map-mongo-error';
import { toPartialRow, toRow, type Row } from './_internal/stored-rows';

/** A subject's quota row: its release ids, and who it belongs to. */
export type UserDownloadQuota = Row<'userDownloadQuota'>;

/** The one field a subject's row is keyed by; the other is never written. */
const keyOf = (subject: DownloadSubject): { userId: string } | { visitorId: string } =>
  subject.kind === 'user' ? { userId: subject.userId } : { visitorId: subject.visitorId };

/**
 * Repository for managing freemium download quota records.
 *
 * A quota row is keyed by exactly one of `userId` (authenticated subjects) or
 * `visitorId` (anonymous guests identified by the `boudreaux_visitor_id`
 * cookie). The two keying strategies are kept disjoint by sparse unique
 * indexes on each field. Failures surface as a `DataError`.
 *
 * Feature: 007-free-digital-downloads (guest support)
 */
export class UserDownloadQuotaRepository {
  /**
   * The releases the subject has taken free so far — the lifetime cap's
   * state. A read only: a subject with no row has taken none.
   */
  async findReleaseIds(subject: DownloadSubject): Promise<string[]> {
    return runQuery(async () => {
      const quota = await dataModel('userDownloadQuota')
        .findOne(keyOf(subject), { uniqueReleaseIds: 1 })
        .lean();
      return quota
        ? toPartialRow('userDownloadQuota', quota, ['uniqueReleaseIds']).uniqueReleaseIds
        : [];
    });
  }

  /**
   * Atomically add a release ID to the subject's download quota.
   *
   * A single upsert handles both the create (a row keyed by the subject,
   * holding this release) and update (push the release) cases, saving the
   * extra find-or-create round trip on the hot download path.
   */
  async addUniqueRelease(subject: DownloadSubject, releaseId: string): Promise<UserDownloadQuota> {
    return runQuery(async () =>
      toRow(
        'userDownloadQuota',
        await dataModel('userDownloadQuota')
          .findOneAndUpdate(
            keyOf(subject),
            { $push: { uniqueReleaseIds: releaseId } },
            { upsert: true, returnDocument: 'after' }
          )
          .orFail()
          .lean()
      )
    );
  }
}
