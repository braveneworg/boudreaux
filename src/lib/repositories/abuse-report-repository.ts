/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';

import { containsText } from './_internal/filter-kit';
import { runQuery } from './_internal/map-mongo-error';
import { projectionOf, toPartialRow, toRow, type Row } from './_internal/stored-rows';

import type { Types } from 'mongoose';

interface CreateAbuseReportData {
  reportedUserId: string;
  reporterId: string;
  reporterFingerprint: string | null;
}

interface ListReportedUsersParams {
  /** Case-insensitive username/email filter, asked of the reported users alone. */
  search?: string;
}

export interface ReportedUserSummary {
  userId: string;
  username: string | null;
  email: string;
  reportCount: number;
  latestReportedAt: Date;
  /** A moderator has removed them from the message board. */
  removedFromBoard: boolean;
}

/** The reports about one user, counted. */
interface ReportGroup {
  _id: Types.ObjectId;
  reportCount: number;
  latestReportedAt: Date | null;
}

const USER_FIELDS = ['id', 'username', 'email'] as const;

/** The users a search finds: whose username or email contains it; all for a blank one. */
const matching = (search: string | undefined): object => {
  const term = search?.trim();
  return term ? { $or: [{ username: containsText(term) }, { email: containsText(term) }] } : {};
};

/** When reports were created, for a window that reaches back from now. */
const within = (sinceMs: number): { createdAt: { $gte: Date } } => ({
  createdAt: { $gte: new Date(Date.now() - sinceMs) },
});

/** The ids of those among the users whom a moderator has removed from the board. */
const removedFromBoard = async (userIds: Types.ObjectId[]): Promise<Set<string>> => {
  const members = await dataModel('boardMember')
    .find({ userId: { $in: userIds } }, { userId: 1, removedAt: 1 })
    .lean();
  return new Set(members.filter(({ removedAt }) => removedAt).map(({ userId }) => String(userId)));
};

/**
 * Data access for abuse reports. Privacy-critical: callers
 * MUST be careful never to surface `reporterId` or `reporterFingerprint`
 * beyond the rate-limit / audit boundary. Admin-facing methods on this
 * class deliberately omit those fields from their return shapes.
 */
export class AbuseReportRepository {
  /** Insert a new report. Returns the persisted row including its id. */
  static async create({
    reportedUserId,
    reporterId,
    reporterFingerprint,
  }: CreateAbuseReportData): Promise<Row<'abuseReport'>> {
    return runQuery(async () => {
      const report = { reportedUserId, reporterId, reporterFingerprint };
      return toRow('abuseReport', (await dataModel('abuseReport').create(report)).toObject());
    });
  }

  /**
   * Count reports submitted by a given reporter against a specific
   * target inside a rolling time window. Used by the per-pair rate
   * limit when Redis is unavailable (defense-in-depth).
   */
  static async countByReporterAndTarget({
    reporterId,
    reportedUserId,
    sinceMs,
  }: {
    reporterId: string;
    reportedUserId: string;
    sinceMs: number;
  }): Promise<number> {
    return runQuery(async () =>
      dataModel('abuseReport').countDocuments({ reporterId, reportedUserId, ...within(sinceMs) })
    );
  }

  /**
   * Count all reports submitted by a given reporter inside a rolling
   * time window. Used by the global per-reporter rate limit.
   */
  static async countByReporter({
    reporterId,
    sinceMs,
  }: {
    reporterId: string;
    sinceMs: number;
  }): Promise<number> {
    return runQuery(async () =>
      dataModel('abuseReport').countDocuments({ reporterId, ...within(sinceMs) })
    );
  }

  /**
   * Group reports by target user for the admin moderation table.
   * Returns one row per reported user with the count and most recent
   * report timestamp. Excludes any reporter-identifying fields. A search
   * filters the users of the groups, so it never reads a user nobody
   * reported.
   */
  static async listReportedUsers({
    search,
  }: ListReportedUsersParams): Promise<ReportedUserSummary[]> {
    return runQuery(async () => {
      const groups = await dataModel('abuseReport').aggregate<ReportGroup>([
        {
          $group: {
            _id: '$reportedUserId',
            reportCount: { $sum: 1 },
            latestReportedAt: { $max: '$createdAt' },
          },
        },
      ]);
      if (groups.length === 0) return [];

      const ids = groups.map(({ _id }) => _id);
      const [users, removed] = await Promise.all([
        dataModel('user')
          .find({ _id: { $in: ids }, ...matching(search) }, projectionOf(USER_FIELDS))
          .lean(),
        removedFromBoard(ids),
      ]);
      const userById = new Map(
        users.map((user) => [String(user._id), toPartialRow('user', user, USER_FIELDS)])
      );

      return groups
        .flatMap(({ _id, reportCount, latestReportedAt }): ReportedUserSummary[] => {
          const user = userById.get(String(_id));
          if (!user) return [];
          const { id: userId, username, email } = user;
          return [
            {
              userId,
              username,
              email,
              reportCount,
              latestReportedAt: latestReportedAt ?? new Date(0),
              removedFromBoard: removed.has(userId),
            },
          ];
        })
        .sort((a, b) => b.latestReportedAt.getTime() - a.latestReportedAt.getTime());
    });
  }
}
