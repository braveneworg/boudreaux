/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type { CreateSmsBlastData, SmsBlastRecord } from '@/lib/types/domain';

import { runQuery } from './_internal/map-mongo-error';
import { toRow, type Row } from './_internal/stored-rows';

import type { AssertExact } from './_internal/drift';

// Compile-time drift guard: fails `pnpm run typecheck` if the hand-written
// domain record diverges from the stored row.
type _SmsBlastDrift = AssertExact<SmsBlastRecord, Row<'smsBlast'>>;
const _smsBlastDrift: _SmsBlastDrift = true;

/**
 * Data access for the SMS blast history. Returns hand-written domain types;
 * failures surface as a `DataError`. Business logic (recipient selection,
 * chunked sending, ServiceResponse wrapping) stays in the service.
 */
export class SmsBlastRepository {
  /** Persist a completed SMS blast record. */
  static async create(data: CreateSmsBlastData): Promise<SmsBlastRecord> {
    return runQuery(async () =>
      toRow('smsBlast', (await dataModel('smsBlast').create(data)).toObject())
    );
  }

  /**
   * Return the most-recent blast records, newest first.
   * Used by the admin announcements history view.
   */
  static async findRecent(take: number): Promise<SmsBlastRecord[]> {
    // MongoDB reads a limit of 0 as no limit.
    if (take === 0) return [];
    return runQuery(async () => {
      const stored = await dataModel('smsBlast').find().sort({ createdAt: -1 }).limit(take).lean();
      return stored.map((blast) => toRow('smsBlast', blast));
    });
  }

  /**
   * How many blasts were sent after a moment, or how many were ever sent
   * when there is none: the message board's count of unread announcements.
   */
  static async countSince(since: Date | null): Promise<number> {
    return runQuery(async () =>
      dataModel('smsBlast').countDocuments(since === null ? {} : { createdAt: { $gt: since } })
    );
  }
}
