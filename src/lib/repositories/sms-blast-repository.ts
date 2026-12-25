/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type { CreateSmsBlastData, SmsBlastRecord } from '@/lib/types/domain';

import { repository } from './_internal/repository';
import { toRow, type Row } from './_internal/stored-rows';

import type { AssertExact } from './_internal/drift';

// Compile-time drift guard: fails `pnpm run typecheck` if the hand-written
// domain record diverges from the stored row.
type _SmsBlastDrift = AssertExact<SmsBlastRecord, Row<'smsBlast'>>;
const _smsBlastDrift: _SmsBlastDrift = true;

/**
 * Data access for the SMS blast history. Returns hand-written domain types.
 * Declared through `repository()` (ADR-0037), so every method's failure
 * leaves as a `DataError`. Business logic (recipient selection, chunked
 * sending, ServiceResponse wrapping) stays in the service.
 */
export const SmsBlastRepository = repository({
  /** Persist a completed SMS blast record. */
  create: async (data: CreateSmsBlastData): Promise<SmsBlastRecord> =>
    toRow('smsBlast', (await dataModel('smsBlast').create(data)).toObject()),

  /**
   * Return the most-recent blast records, newest first.
   * Used by the admin announcements history view.
   */
  findRecent: async (take: number): Promise<SmsBlastRecord[]> => {
    // MongoDB reads a limit of 0 as no limit.
    if (take === 0) return [];
    const stored = await dataModel('smsBlast').find().sort({ createdAt: -1 }).limit(take).lean();
    return stored.map((blast) => toRow('smsBlast', blast));
  },

  /**
   * How many blasts were sent after a moment, or how many were ever sent
   * when there is none: the message board's count of unread announcements.
   */
  countSince: async (since: Date | null): Promise<number> =>
    dataModel('smsBlast').countDocuments(since === null ? {} : { createdAt: { $gt: since } }),
});
