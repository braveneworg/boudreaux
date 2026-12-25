/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import type { DigitalFormatType } from '@/lib/constants/digital-formats';
import { dataModel } from '@/lib/mongoose';
import type { DownloadMode } from '@/lib/services/download-gate/types';

import {
  formatDownloadsOf,
  releaseDownloadCountOf,
  releaseUserCountOf,
  userDownloadCountOf,
  type DownloadDateRange,
  type FormatDownloads,
} from './_internal/download-analytics';
import { repository } from './_internal/repository';
import { toPartialRow, toRow, type Row } from './_internal/stored-rows';

/** A logged download: who, what, under which rules, and how it went. */
export type DownloadEvent = Row<'downloadEvent'>;

/** The identity a free window is counted for: one visitor, a visitor's ids, or a user. */
type WindowIdentity = { visitorId: string } | { visitorIds: string[] } | { userId: string };

/** The filter clause that keys a free window to its identity. */
const identityFilter = (identity: WindowIdentity): object =>
  'userId' in identity
    ? { userId: identity.userId }
    : 'visitorIds' in identity
      ? { visitorId: { $in: identity.visitorIds } }
      : { visitorId: identity.visitorId };

/**
 * Data access for download events: the audit log of every download, the
 * free throttle's window, and the admin analytics. Declared through
 * `repository()` (ADR-0037), so every method's failure leaves as a
 * `DataError`.
 */
export const DownloadEventRepository = repository({
  /**
   * Log a download event with user, release, and format information
   *
   * @param data - Download event details
   * @returns Created download event record
   */
  logDownloadEvent: async (data: {
    userId: string | null;
    visitorId?: string | null;
    releaseId: string;
    formatType: DigitalFormatType;
    success: boolean;
    errorCode?: string | null;
    /** Which rules the download ran under (ADR-0018); null on a failure before a decision. */
    mode?: DownloadMode | null;
    ipAddress: string;
    userAgent: string;
  }): Promise<DownloadEvent> => {
    const created = await dataModel('downloadEvent').create({
      userId: data.userId,
      visitorId: data.visitorId ?? null,
      releaseId: data.releaseId,
      formatType: data.formatType,
      success: data.success,
      errorCode: data.errorCode ?? null,
      mode: data.mode ?? null,
      ipAddress: data.ipAddress,
      userAgent: data.userAgent,
    });
    return toRow('downloadEvent', created.toObject());
  },

  /** A release's successful downloads per format, within the optional bounds. */
  getAnalyticsByRelease: async (
    releaseId: string,
    options?: DownloadDateRange
  ): Promise<FormatDownloads[]> => formatDownloadsOf(releaseId, options),

  /** A user's successful downloads, within the optional bounds. */
  getAnalyticsByUser: async (
    userId: string,
    options?: DownloadDateRange
  ): Promise<{ totalDownloads: number }> => ({
    totalDownloads: await userDownloadCountOf(userId, options),
  }),

  /** How many users made a successful download of a release; anonymous ones are left out. */
  getUniqueUsers: async (releaseId: string, options?: DownloadDateRange): Promise<number> =>
    releaseUserCountOf(releaseId, options),

  /** A release's successful downloads, within the optional bounds. */
  getTotalDownloads: async (releaseId: string, options?: DownloadDateRange): Promise<number> =>
    releaseDownloadCountOf(releaseId, options),

  /**
   * Count successful free-mode download events within a rolling window — the
   * free throttle (CONTEXT.md "free tier", ADR-0018). Supports three identity
   * scopes:
   *
   * 1. `visitorId: string` — single anonymous identity.
   * 2. `visitorIds: string[]` — union of anonymous identities, used when
   *    cookie and fingerprint resolve to different `VisitorIdentity` rows
   *    (FR-019 conflict resolution).
   * 3. `userId: string` — authenticated user (identity resolution skipped).
   *
   * Boundary semantics: events at exactly `windowStart` are **included**
   * (`$gte`). Returns `{ count, oldestInWindow }` where `oldestInWindow` is
   * the earliest `downloadedAt` of the matched events (used to compute
   * `resetsAt = oldestInWindow + windowDuration`), or `null` when no events
   * match.
   */
  countFreeDownloadsInWindow: async (
    params: { releaseId: string; windowStart: Date } & WindowIdentity
  ): Promise<{ count: number; oldestInWindow: Date | null }> => {
    // Treat empty visitorIds[] as "no events" without hitting the DB.
    if ('visitorIds' in params && params.visitorIds.length === 0) {
      return { count: 0, oldestInWindow: null };
    }
    const filter = {
      ...identityFilter(params),
      releaseId: params.releaseId,
      success: true,
      // Only free-mode rows tick the free throttle (ADR-0018). Rows written
      // before `mode` existed have no mode and stop counting as the 24h
      // window passes them; a paid download never counts.
      mode: 'free',
      downloadedAt: { $gte: params.windowStart },
    };
    const events = dataModel('downloadEvent');
    const [count, oldest] = await Promise.all([
      events.countDocuments(filter).exec(),
      events.findOne(filter, { downloadedAt: 1 }).sort({ downloadedAt: 1 }).lean(),
    ]);
    return {
      count,
      oldestInWindow: oldest
        ? toPartialRow('downloadEvent', oldest, ['downloadedAt']).downloadedAt
        : null,
    };
  },
});
