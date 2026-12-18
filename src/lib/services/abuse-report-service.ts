/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
import 'server-only';

import {
  AbuseReportRepository,
  type ReportedUserSummary,
} from '@/lib/repositories/abuse-report-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import {
  checkAbuseReportRateLimit,
  type AbuseReportRateLimitTier,
} from '@/lib/utils/abuse-report-rate-limit';
import { loggers } from '@/lib/utils/logger';

export type SubmitAbuseReportResult =
  | { ok: true }
  | { ok: false; code: 'rate_limited'; tier: AbuseReportRateLimitTier; retryAfterSeconds: number }
  | { ok: false; code: 'self_report' }
  | { ok: false; code: 'unknown_error' };

interface SubmitAbuseReportInput {
  /** Trusted server-side reporter id, sourced from `auth()`. */
  reporterId: string;
  /** Free-form username typed by the reporter. */
  reportedUsername: string;
  /** Server-side request fingerprint hash (see visitor-fingerprint.ts). */
  reporterFingerprint: string | null;
}

interface ListReportedUsersInput {
  /** Part of a username or an email, case ignored. */
  search?: string;
  skip?: number;
  take?: number;
}

/** One page of reported users, and where the next page starts (`null`: none). */
export interface ReportedUsersPage {
  rows: ReportedUserSummary[];
  nextSkip: number | null;
}

/**
 * Submit an abuse report against a username.
 *
 * Designed to be username-enumeration-safe: callers receive `{ ok: true }`
 * whether or not the reported username resolves to a real account, so a
 * malicious user cannot use the report endpoint as a "does this user
 * exist" oracle. Reports against non-existent usernames are silently
 * discarded (logged server-side for admin audit).
 *
 * Rate-limit decisions still surface (so the legitimate reporter sees
 * a friendly "you have already reported this user" message), but only
 * AFTER a real target is resolved so the rate-limit response itself
 * cannot be used as the enumeration oracle either.
 */
export class AbuseReportService {
  static async submit(input: SubmitAbuseReportInput): Promise<SubmitAbuseReportResult> {
    const username = input.reportedUsername.trim();
    if (!username) {
      return { ok: true };
    }

    const reportedUser = await UserRepository.findByUsername(username);

    if (!reportedUser) {
      // Log for admin audit but tell the caller everything's fine — no
      // enumeration oracle. Caller still sees the "thank you" confirmation.
      loggers.abuseReports.warn(
        `[AbuseReportService] report against unknown username "${username}" by reporter ${input.reporterId}`
      );
      return { ok: true };
    }

    if (reportedUser.id === input.reporterId) {
      return { ok: false, code: 'self_report' };
    }

    const limit = await checkAbuseReportRateLimit({
      reporterId: input.reporterId,
      reportedUserId: reportedUser.id,
    });
    if (!limit.success && limit.blockedBy) {
      return {
        ok: false,
        code: 'rate_limited',
        tier: limit.blockedBy,
        retryAfterSeconds: limit.retryAfterSeconds,
      };
    }

    try {
      await AbuseReportRepository.create({
        reportedUserId: reportedUser.id,
        reporterId: input.reporterId,
        reporterFingerprint: input.reporterFingerprint,
      });
    } catch (error) {
      loggers.abuseReports.error('[AbuseReportService] failed to persist abuse report', error);
      return { ok: false, code: 'unknown_error' };
    }

    return { ok: true };
  }

  /**
   * One page of the users who have been reported, the most recently reported
   * first, for the admins who decide what to do about them. Who reported them
   * is not in it.
   *
   * The repository groups the reports in the database, filtered by `search`
   * there, and returns every group: MongoDB cannot page a `groupBy` cleanly.
   * The page is cut here. There is one row per reported user, so the list is
   * short.
   */
  static async listReportedUsers({
    search,
    skip = 0,
    take = 24,
  }: ListReportedUsersInput = {}): Promise<ReportedUsersPage> {
    const matches = await AbuseReportRepository.listReportedUsers({ windowDays: null, search });
    const end = skip + take;

    return { rows: matches.slice(skip, end), nextSkip: end < matches.length ? end : null };
  }
}
