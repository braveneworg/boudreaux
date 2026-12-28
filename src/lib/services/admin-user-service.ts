/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { UserRepository } from '@/lib/repositories/user-repository';
import { isDataErrorWithCode } from '@/lib/types/domain/errors';
import type { UserPageQuery, UserRoleRecord } from '@/lib/types/domain/user';
import type { PaginatedResponse } from '@/lib/types/pagination';
import { loggers } from '@/lib/utils/logger';
import { isAdminRole } from '@/lib/utils/roles';

/** A user as the admin area's list of users shows them. */
export interface AdminUserListing {
  userId: string;
  username: string | null;
  email: string;
  isAdmin: boolean;
  isBanned: boolean;
  joinedAt: Date;
}

/**
 * How a request to make a user an admin ended. Only `'made'` wrote anything;
 * `'already-admin'` is the same end state, reached before.
 */
export type MakeAdminOutcome = 'made' | 'already-admin' | 'banned' | 'not-found';

/** Why a user cannot be made an admin as they are stored, or `null` when they can. */
const refusalFor = (user: UserRoleRecord | null): Exclude<MakeAdminOutcome, 'made'> | null => {
  if (!user) {
    return 'not-found';
  }
  if (isAdminRole(user.role)) {
    return 'already-admin';
  }

  return user.banned ? 'banned' : null;
};

/**
 * The admin area's users (`/admin/users`): the list, and making one of them
 * an admin. The action gate and `withAdmin` decide that it is an admin who
 * asks; nothing here checks the caller.
 */
export const AdminUserService = {
  /**
   * One page of the users a search finds, the last to join first.
   *
   * @param query - Part of a username or an email (blank for everyone), where
   * the page starts and how long it is.
   * @returns The page, and where the next one starts; `null` at the end.
   */
  listUsers: async ({
    search,
    skip,
    take,
  }: UserPageQuery): Promise<PaginatedResponse<AdminUserListing>> => {
    // One more than the page holds says whether another page follows.
    const found = await UserRepository.findPage({ search, skip, take: take + 1 });

    return {
      rows: found.slice(0, take).map(({ id, username, email, role, banned, createdAt }) => ({
        userId: id,
        username,
        email,
        isAdmin: isAdminRole(role),
        isBanned: banned === true,
        joinedAt: createdAt,
      })),
      nextSkip: found.length > take ? skip + take : null,
    };
  },

  /**
   * Make a user an admin, and record who did it in the audit log. A banned
   * user is refused: lifting the ban comes first. The server reads the role
   * from the database on each request, but the proxy's gate on `/admin`
   * reads it from the session's cookie cache, so a user who is signed in may
   * wait for that cache to run out (five minutes) before they are let in.
   *
   * @param userId - Whom to make an admin.
   * @param byUserId - The admin who asked, for the audit log.
   * @returns How it ended; see {@link MakeAdminOutcome}.
   * @throws The repository's `DataError` when the database fails.
   */
  makeAdmin: async (userId: string, byUserId: string): Promise<MakeAdminOutcome> => {
    const refusal = refusalFor(await UserRepository.findRoleById(userId));
    if (refusal) {
      return refusal;
    }

    try {
      await UserRepository.grantAdminRole(userId);
    } catch (error) {
      if (!isDataErrorWithCode(error, 'NOT_FOUND')) {
        throw error;
      }
      // The write matches no banned user and nobody: one of the two happened
      // since the read above. Read again to say which.
      const since = refusalFor(await UserRepository.findRoleById(userId));
      if (!since) {
        throw error;
      }

      return since;
    }
    loggers.audit.info('A user was made an admin', { userId, byUserId });

    return 'made';
  },
};
