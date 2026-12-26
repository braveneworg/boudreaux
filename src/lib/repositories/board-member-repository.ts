/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { projectionOf, toPartialRow, toRow, type Row } from '@fakefour/data-models';

import type { BoardMemberRole } from '@/lib/constants/board';
import { dataModel } from '@/lib/mongoose';
import type {
  BoardAttachingMemberRecord,
  BoardAuthorRecord,
  BoardMemberRecord,
  BoardMemberWithUserRecord,
} from '@/lib/types/domain/board-records';

import { inModeratorListOrder } from './_internal/board-member-order';
import { findAuthors } from './_internal/board-rows';
import { containsText, inTexts, isPresent } from './_internal/filter-kit';
import { joinRows } from './_internal/join-rows';
import { repository } from './_internal/repository';

import type { AssertExact } from './_internal/drift';

// Fail `pnpm run typecheck` if a hand-written record drifts from the stored row.
type _MemberDrift = AssertExact<BoardMemberRecord, Row<'boardMember'>>;
const _memberDrift: _MemberDrift = true;

/** What a member list may show of a user; never their email. */
type ShownUserField = 'username' | 'role';

/** Stored members, each with these fields of its user. One whose user is not stored is left out. */
const withUsers = async <F extends ShownUserField>(
  stored: object[],
  fields: readonly F[]
): Promise<Array<BoardMemberRecord & { user: Pick<Row<'user'>, F> }>> => {
  const members = stored.map((member) => toRow('boardMember', member));
  const users = await dataModel('user')
    .find({ _id: { $in: members.map(({ userId }) => userId) } }, projectionOf(['id', ...fields]))
    .lean();
  const userById = new Map(
    users.map((user) => [String(user._id), toPartialRow('user', user, fields)])
  );
  return joinRows(
    members,
    userById,
    ({ userId }) => userId,
    (member, user) => ({ ...member, user })
  );
};

/** Write to a user's member row, making it when they have none. */
const upsertMember = async (userId: string, fields: Partial<BoardMemberRecord>): Promise<void> => {
  await dataModel('boardMember').updateOne({ userId }, { $set: fields }, { upsert: true });
};

/** Write to a user's member row, if they have one. */
const updateMember = async (userId: string, fields: Partial<BoardMemberRecord>): Promise<void> => {
  await dataModel('boardMember').updateOne({ userId }, { $set: fields });
};

/**
 * Data-access layer for the `BoardMember` model (ADR-0032): what the board
 * knows of a user beyond their account. A row is written the first time
 * there is something to say (a role, a removal, or the moment they last
 * opened the announcements) and the first time they write to the board,
 * which claims it (`_internal/board-member-claim.ts`). So a user with no
 * row, or with one that says nothing, is a plain member.
 * Removing and restoring a member live in `BoardModerationRepository`.
 * Declared through `repository()` (ADR-0037), so every method's failure
 * leaves as a `DataError`.
 */
export const BoardMemberRepository = repository({
  /** The member row of a user. Returns `null` for one who never needed a row. */
  findByUserId: async (userId: string): Promise<BoardMemberRecord | null> => {
    const stored = await dataModel('boardMember').findOne({ userId }).lean();
    return stored && toRow('boardMember', stored);
  },

  /** Record that a member opened the announcements at `at`. */
  markAnnouncementsRead: async (userId: string, at: Date): Promise<void> =>
    upsertMember(userId, { announcementsReadAt: at }),

  /** Make a user a moderator, or a plain member again. */
  setRole: async (userId: string, role: BoardMemberRole): Promise<void> =>
    upsertMember(userId, { role }),

  /**
   * Every moderator and every removed member: the removed first, the most
   * recently removed at the top, then the moderators by username. A
   * moderator who is removed is listed once, with the removed. Nothing a
   * member writes themselves moves them (`inModeratorListOrder`).
   */
  findModeratorsAndRemoved: async (): Promise<BoardMemberWithUserRecord[]> =>
    inModeratorListOrder(
      await withUsers(
        await dataModel('boardMember')
          .find({ $or: [{ role: 'MODERATOR' }, isPresent('removedAt')] })
          .lean(),
        ['username']
      )
    ),

  /**
   * Every member a moderator let attach video and audio, the most recently
   * let first, with their site role: the leave stays on the row of a member
   * who is removed, or who has since become a moderator or an admin.
   */
  findAllowedToAttach: async (): Promise<BoardAttachingMemberRecord[]> =>
    withUsers(
      await dataModel('boardMember')
        .find(isPresent('attachAllowedAt'))
        .sort({ attachAllowedAt: -1 })
        .lean(),
      ['username', 'role']
    ),

  /** Let a user attach video and audio to their messages. */
  allowAttaching: async (userId: string, by: string, at: Date): Promise<void> =>
    upsertMember(userId, { attachAllowedAt: at, attachAllowedBy: by }),

  /** Make a user with no leave to attach a super user: the leave and the exemption, in one write. */
  allowAttachingExempt: async (userId: string, by: string, at: Date): Promise<void> =>
    upsertMember(userId, {
      attachAllowedAt: at,
      attachAllowedBy: by,
      attachExemptAt: at,
      attachExemptBy: by,
    }),

  /** Take a user's leave to attach back, and with it any exemption from approval. */
  disallowAttaching: async (userId: string): Promise<void> =>
    updateMember(userId, {
      attachAllowedAt: null,
      attachAllowedBy: null,
      attachExemptAt: null,
      attachExemptBy: null,
    }),

  /** Exempt a member's attachments from approval, or with `null` stop exempting them. */
  setAttachExempt: async (userId: string, exempt: { by: string; at: Date } | null): Promise<void> =>
    updateMember(userId, {
      attachExemptAt: exempt?.at ?? null,
      attachExemptBy: exempt?.by ?? null,
    }),

  /** What a board row shows of each named user, in no promised order. */
  findAuthorsByIds: async (ids: string[]): Promise<BoardAuthorRecord[]> => {
    if (ids.length === 0) {
      return [];
    }

    return findAuthors({ _id: { $in: ids } });
  },

  /** The users who hold the named usernames, whatever the case they were typed in. */
  findAuthorsByUsernames: async (usernames: string[]): Promise<BoardAuthorRecord[]> => {
    if (usernames.length === 0) {
      return [];
    }

    return findAuthors({ username: inTexts(usernames) });
  },

  /** The users whose username holds the text, whatever the case: part of a name finds them. */
  findAuthorsByUsernameContaining: async (text: string): Promise<BoardAuthorRecord[]> =>
    findAuthors({ username: containsText(text) }),
});
