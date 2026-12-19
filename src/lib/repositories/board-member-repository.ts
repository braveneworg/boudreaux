/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import type { BoardMemberRole } from '@/lib/constants/board';
import { prisma } from '@/lib/prisma';
import type {
  BoardAttachingMemberRecord,
  BoardAuthorRecord,
  BoardMemberRecord,
  BoardMemberWithUserRecord,
} from '@/lib/types/domain/board-records';

import { boardAuthorSelect } from './_internal/board-shapes';
import { inTexts, isPresent } from './_internal/where-kit';

import type { AssertExact } from './_internal/drift';
import type { Prisma } from '@prisma/client';

/** A member with the name a list shows; never their email. */
const userInclude = {
  user: { select: { username: true } },
} as const satisfies Prisma.BoardMemberInclude;

const attachingUserInclude = {
  user: { select: { username: true, role: true } },
} as const satisfies Prisma.BoardMemberInclude;

// Fail `pnpm run typecheck` if a hand-written record drifts from its payload.
type _MemberDrift = AssertExact<
  BoardMemberRecord,
  Prisma.BoardMemberGetPayload<Record<string, never>>
>;
const _memberDrift: _MemberDrift = true;

type _WithUserDrift = AssertExact<
  BoardMemberWithUserRecord,
  Prisma.BoardMemberGetPayload<{ include: typeof userInclude }>
>;
const _withUserDrift: _WithUserDrift = true;

type _AttachingDrift = AssertExact<
  BoardAttachingMemberRecord,
  Prisma.BoardMemberGetPayload<{ include: typeof attachingUserInclude }>
>;
const _attachingDrift: _AttachingDrift = true;

/**
 * Data-access layer for the `BoardMember` model (ADR-0032): what the board
 * knows of a user beyond their account. A row is written the first time
 * there is something to say (a role, a removal, or the moment they last
 * opened the announcements), so a user with no row is a plain member.
 * Removing and restoring a member live in `BoardModerationRepository`.
 */
export class BoardMemberRepository {
  /** The member row of a user. Returns `null` for one who never needed a row. */
  static async findByUserId(userId: string): Promise<BoardMemberRecord | null> {
    return prisma.boardMember.findUnique({ where: { userId } });
  }

  /** Record that a member opened the announcements at `at`. */
  static async markAnnouncementsRead(userId: string, at: Date): Promise<void> {
    await prisma.boardMember.upsert({
      where: { userId },
      create: { userId, announcementsReadAt: at },
      update: { announcementsReadAt: at },
    });
  }

  /** Make a user a moderator, or a plain member again. */
  static async setRole(userId: string, role: BoardMemberRole): Promise<void> {
    await prisma.boardMember.upsert({
      where: { userId },
      create: { userId, role },
      update: { role },
    });
  }

  /** Every moderator and every removed member, the most recently changed first. */
  static async findModeratorsAndRemoved(): Promise<BoardMemberWithUserRecord[]> {
    return prisma.boardMember.findMany({
      where: { OR: [{ role: 'MODERATOR' }, isPresent('removedAt')] },
      include: userInclude,
      orderBy: { updatedAt: 'desc' },
    });
  }

  /**
   * Every member a moderator let attach video and audio, the most recently
   * let first, with their site role: the leave stays on the row of a member
   * who is removed, or who has since become a moderator or an admin.
   */
  static async findAllowedToAttach(): Promise<BoardAttachingMemberRecord[]> {
    return prisma.boardMember.findMany({
      where: isPresent('attachAllowedAt'),
      include: attachingUserInclude,
      orderBy: { attachAllowedAt: 'desc' },
    });
  }

  /** Let a user attach video and audio to their messages. */
  static async allowAttaching(userId: string, by: string, at: Date): Promise<void> {
    const allowed = { attachAllowedAt: at, attachAllowedBy: by };

    await prisma.boardMember.upsert({
      where: { userId },
      create: { userId, ...allowed },
      update: allowed,
    });
  }

  /** Take a user's leave to attach back, and with it any exemption from approval. */
  static async disallowAttaching(userId: string): Promise<void> {
    await prisma.boardMember.updateMany({
      where: { userId },
      data: {
        attachAllowedAt: null,
        attachAllowedBy: null,
        attachExemptAt: null,
        attachExemptBy: null,
      },
    });
  }

  /** Exempt a member's attachments from approval, or with `null` stop exempting them. */
  static async setAttachExempt(
    userId: string,
    exempt: { by: string; at: Date } | null
  ): Promise<void> {
    await prisma.boardMember.updateMany({
      where: { userId },
      data: { attachExemptAt: exempt?.at ?? null, attachExemptBy: exempt?.by ?? null },
    });
  }

  /** What a board row shows of each named user, in no promised order. */
  static async findAuthorsByIds(ids: string[]): Promise<BoardAuthorRecord[]> {
    if (ids.length === 0) {
      return [];
    }

    return prisma.user.findMany({ where: { id: { in: ids } }, select: boardAuthorSelect });
  }

  /** The users who hold the named usernames, whatever the case they were typed in. */
  static async findAuthorsByUsernames(usernames: string[]): Promise<BoardAuthorRecord[]> {
    if (usernames.length === 0) {
      return [];
    }

    return prisma.user.findMany({
      where: { username: inTexts(usernames) },
      select: boardAuthorSelect,
    });
  }
}
