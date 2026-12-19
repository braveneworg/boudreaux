/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { prisma } from '@/lib/prisma';

import { inTexts, isPresent } from './_internal/where-kit';
import { BoardMemberRepository } from './board-member-repository';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    boardMember: { findUnique: vi.fn(), findMany: vi.fn(), upsert: vi.fn() },
    user: { findMany: vi.fn() },
  },
}));

const USER_ID = 'a'.repeat(24);
const AT = new Date('2026-12-17T09:00:00.000Z');

describe('BoardMemberRepository', () => {
  describe('findByUserId', () => {
    it('reads the member row of a user, if they have one', async () => {
      vi.mocked(prisma.boardMember.findUnique).mockResolvedValueOnce(null);

      await expect(BoardMemberRepository.findByUserId(USER_ID)).resolves.toBeNull();
      expect(vi.mocked(prisma.boardMember.findUnique).mock.calls).toEqual([
        [{ where: { userId: USER_ID } }],
      ]);
    });
  });

  describe('markAnnouncementsRead', () => {
    it('stamps when the member last opened the announcements, creating their row', async () => {
      await BoardMemberRepository.markAnnouncementsRead(USER_ID, AT);

      expect(vi.mocked(prisma.boardMember.upsert).mock.calls).toEqual([
        [
          {
            where: { userId: USER_ID },
            create: { userId: USER_ID, announcementsReadAt: AT },
            update: { announcementsReadAt: AT },
          },
        ],
      ]);
    });
  });

  describe('setRole', () => {
    it('stores the role, creating the member’s row', async () => {
      await BoardMemberRepository.setRole(USER_ID, 'MODERATOR');

      expect(vi.mocked(prisma.boardMember.upsert).mock.calls).toEqual([
        [
          {
            where: { userId: USER_ID },
            create: { userId: USER_ID, role: 'MODERATOR' },
            update: { role: 'MODERATOR' },
          },
        ],
      ]);
    });
  });

  describe('findModeratorsAndRemoved', () => {
    it('lists the moderators and the removed members with their usernames', async () => {
      const rows = [{ userId: USER_ID, role: 'MODERATOR', user: { username: 'ann' } }];
      vi.mocked(prisma.boardMember.findMany).mockResolvedValueOnce(rows as never);

      await expect(BoardMemberRepository.findModeratorsAndRemoved()).resolves.toBe(rows);
      expect(vi.mocked(prisma.boardMember.findMany).mock.calls).toEqual([
        [
          {
            where: { OR: [{ role: 'MODERATOR' }, isPresent('removedAt')] },
            include: { user: { select: { username: true } } },
            orderBy: { updatedAt: 'desc' },
          },
        ],
      ]);
    });
  });

  describe('findAuthorsByIds', () => {
    it('reads what a board row shows of each named user', async () => {
      const authors = [{ id: USER_ID, username: 'ann', email: 'ann@example.com' }];
      vi.mocked(prisma.user.findMany).mockResolvedValueOnce(authors as never);

      await expect(BoardMemberRepository.findAuthorsByIds([USER_ID])).resolves.toBe(authors);
      expect(vi.mocked(prisma.user.findMany).mock.calls).toEqual([
        [{ where: { id: { in: [USER_ID] } }, select: { id: true, username: true, email: true } }],
      ]);
    });

    it('asks nothing for no ids', async () => {
      await expect(BoardMemberRepository.findAuthorsByIds([])).resolves.toEqual([]);
      expect(prisma.user.findMany).not.toHaveBeenCalled();
    });
  });

  describe('findAuthorsByUsernames', () => {
    it('reads the users who hold the names, whatever the case', async () => {
      vi.mocked(prisma.user.findMany).mockResolvedValueOnce([]);

      await BoardMemberRepository.findAuthorsByUsernames(['Ann', 'bob']);

      expect(vi.mocked(prisma.user.findMany).mock.calls).toEqual([
        [
          {
            where: { username: inTexts(['Ann', 'bob']) },
            select: { id: true, username: true, email: true },
          },
        ],
      ]);
    });

    it('asks nothing for no names', async () => {
      await expect(BoardMemberRepository.findAuthorsByUsernames([])).resolves.toEqual([]);
      expect(prisma.user.findMany).not.toHaveBeenCalled();
    });
  });
});
