/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { prisma } from '@/lib/prisma';
import type { CreateSmsBlastData, SmsBlastRecord } from '@/lib/types/domain';

import type { AssertExact } from './_internal/drift';
import type { Prisma } from '@prisma/client';

// Compile-time drift guard: fail `pnpm run typecheck` if the hand-written
// domain record diverges from the Prisma payload the queries actually return.
type _SmsBlastDrift = AssertExact<SmsBlastRecord, Prisma.SmsBlastGetPayload<Record<never, never>>>;
const _smsBlastDrift: _SmsBlastDrift = true;

/**
 * Data-access layer for `SmsBlast` records. The only layer that touches Prisma
 * for SMS blast history: it owns the query shapes, surfaces failures as
 * vendor-neutral `DataError`s, and returns hand-written domain types. Business logic (recipient selection, chunked
 * sending, ServiceResponse wrapping) stays in the service.
 */
export class SmsBlastRepository {
  /** Persist a completed SMS blast record. */
  static async create(data: CreateSmsBlastData): Promise<SmsBlastRecord> {
    return prisma.smsBlast.create({ data });
  }

  /**
   * Return the most-recent blast records, newest first.
   * Used by the admin announcements history view.
   */
  static async findRecent(take: number): Promise<SmsBlastRecord[]> {
    return prisma.smsBlast.findMany({
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  /**
   * How many blasts were sent after a moment, or how many were ever sent
   * when there is none: the message board's count of unread announcements.
   */
  static async countSince(since: Date | null): Promise<number> {
    return prisma.smsBlast.count({ where: since === null ? {} : { createdAt: { gt: since } } });
  }
}
