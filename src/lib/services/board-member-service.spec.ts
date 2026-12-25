/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import { SmsBlastRepository } from '@/lib/repositories/sms-blast-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import { boardMemberRecord } from '@/test-utils/board-record-fixtures';

import { BoardAnnouncementService } from './board-announcement-service';
import { withBoardAttachmentsRepublished } from './board-attachment-moderation';
import { BoardMemberService } from './board-member-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: {
    findByUserId: vi.fn(),
    findModeratorsAndRemoved: vi.fn(),
    setRole: vi.fn(),
    markAnnouncementsRead: vi.fn(),
  },
}));
vi.mock('@/lib/repositories/board-moderation-repository', () => ({
  BoardModerationRepository: { restoreMember: vi.fn() },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findRoleByUsername: vi.fn() },
}));
// The draft module is the real one: here nobody holds a draft. What a change
// does to one is in `board-attachment-holder-transitions.spec.ts`.
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findDraftOf: vi.fn(async () => null) },
}));
vi.mock('./board-attachment-moderation', () => ({
  withBoardAttachmentsRepublished: vi.fn(async (_userId: string, restore: () => Promise<void>) =>
    restore()
  ),
}));
vi.mock('@/lib/repositories/sms-blast-repository', () => ({
  SmsBlastRepository: { findRecent: vi.fn() },
}));

const USER_ID = 'a'.repeat(24);
const AT = new Date('2026-12-10T00:00:00.000Z');

const found = (over: { role?: string | null; banned?: boolean | null } = {}) => ({
  id: USER_ID,
  username: 'fan',
  role: 'user',
  banned: false,
  ...over,
});

const failureOf = async (promise: Promise<unknown>): Promise<{ code?: string; message?: string }> =>
  promise.then(
    () => ({}),
    ({ code, message }: { code?: string; message?: string }) => ({ code, message })
  );

describe('BoardMemberService.list', () => {
  it('lists the moderators and the removed members, without their email', async () => {
    vi.mocked(BoardMemberRepository.findModeratorsAndRemoved).mockResolvedValueOnce([
      { ...boardMemberRecord({ role: 'MODERATOR' }), user: { username: 'fan' } },
      { ...boardMemberRecord({ removedAt: AT }), user: { username: null } },
    ]);

    await expect(BoardMemberService.list()).resolves.toEqual([
      { userId: USER_ID, username: 'fan', role: 'MODERATOR', removedAt: null },
      { userId: USER_ID, username: null, role: 'MEMBER', removedAt: '2026-12-10T00:00:00.000Z' },
    ]);
  });
});

describe('BoardMemberService.grantModerator', () => {
  it('makes a user a moderator', async () => {
    vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(found());
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);

    await expect(BoardMemberService.grantModerator('fan')).resolves.toBeUndefined();
    expect(vi.mocked(UserRepository.findRoleByUsername).mock.calls).toEqual([['fan']]);
    expect(vi.mocked(BoardMemberRepository.setRole).mock.calls).toEqual([[USER_ID, 'MODERATOR']]);
  });

  it('refuses a username nobody has', async () => {
    vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(null);

    await expect(failureOf(BoardMemberService.grantModerator('ghost'))).resolves.toEqual({
      code: 'NOT_FOUND',
      message: 'No user has that username.',
    });
  });

  it.each([
    [
      'a suspended account',
      found({ banned: true }),
      null,
      'That account is suspended, so it cannot be made a moderator.',
    ],
    [
      'an admin',
      found({ role: 'admin' }),
      null,
      'That user is an admin, who can already moderate the board.',
    ],
    [
      'a member removed from the board',
      found(),
      boardMemberRecord({ removedAt: AT }),
      'That user was removed from the board. Let them back first.',
    ],
    [
      'a moderator',
      found(),
      boardMemberRecord({ role: 'MODERATOR' }),
      'That user is already a moderator.',
    ],
    // Removed outranks the rest: a removed member moderates nothing, admin or not.
    [
      'a removed member as removed, though an admin by their site role',
      found({ role: 'admin' }),
      boardMemberRecord({ removedAt: AT }),
      'That user was removed from the board. Let them back first.',
    ],
  ])('refuses %s', async (_name, user, member, message) => {
    vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(user);
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(member);

    await expect(failureOf(BoardMemberService.grantModerator('fan'))).resolves.toEqual({
      code: 'INVALID_INPUT',
      message,
    });
    expect(BoardMemberRepository.setRole).not.toHaveBeenCalled();
  });
});

describe('BoardMemberService.removeModerator', () => {
  it('returns a moderator to a plain member', async () => {
    vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(found());
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ role: 'MODERATOR' })
    );

    await BoardMemberService.removeModerator('fan');

    expect(vi.mocked(BoardMemberRepository.setRole).mock.calls).toEqual([[USER_ID, 'MEMBER']]);
    // The draft module's work is caught and logged: only the read shows it ran.
    expect(vi.mocked(BoardAttachmentRepository.findDraftOf).mock.calls).toEqual([[USER_ID]]);
  });

  it('refuses a user who is not a moderator', async () => {
    vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(found());
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);

    await expect(failureOf(BoardMemberService.removeModerator('fan'))).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'That user is not a moderator.',
    });
  });
});

describe('BoardMemberService.restore', () => {
  it('lets a removed member back', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ removedAt: AT })
    );

    await BoardMemberService.restore(USER_ID);

    expect(vi.mocked(BoardModerationRepository.restoreMember).mock.calls).toEqual([[USER_ID]]);
  });

  it('shows their messages again only with their attachments back on the CDN', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ removedAt: AT })
    );
    vi.mocked(withBoardAttachmentsRepublished).mockResolvedValueOnce(undefined);

    await BoardMemberService.restore(USER_ID);

    expect([
      vi.mocked(withBoardAttachmentsRepublished).mock.calls.map(([userId]) => userId),
      vi.mocked(BoardModerationRepository.restoreMember).mock.calls,
    ]).toEqual([[USER_ID], []]);
  });

  it.each([
    ['a member who is not removed', boardMemberRecord()],
    ['a user with no member row', null],
  ])('refuses %s', async (_name, member) => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(member);

    await expect(failureOf(BoardMemberService.restore(USER_ID))).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'That member is not removed from the board.',
    });
    expect(BoardModerationRepository.restoreMember).not.toHaveBeenCalled();
  });
});

describe('BoardAnnouncementService', () => {
  const viewer: BoardViewer = {
    id: USER_ID,
    username: 'fan',
    isAdmin: false,
    isModerator: false,
    isRemoved: false,
    attaches: 'never',
  };
  const blast = (id: string, createdAt: Date) => ({
    id,
    message: `Doors at 8.\n\nOpt out: https://example.com/profile`,
    sentById: 'admin-id',
    sentByEmail: 'admin@example.com',
    recipientCount: 10,
    sentCount: 9,
    failedCount: 1,
    createdAt,
  });

  it('lists what was sent, without the opt-out line or who sent it', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ announcementsReadAt: AT })
    );
    vi.mocked(SmsBlastRepository.findRecent).mockResolvedValueOnce([
      blast('b2', new Date('2026-12-11T00:00:00.000Z')),
      blast('b1', new Date('2026-12-09T00:00:00.000Z')),
    ]);

    await expect(BoardAnnouncementService.list(viewer)).resolves.toEqual([
      { id: 'b2', message: 'Doors at 8.', sentAt: '2026-12-11T00:00:00.000Z', unread: true },
      { id: 'b1', message: 'Doors at 8.', sentAt: '2026-12-09T00:00:00.000Z', unread: false },
    ]);
    expect(vi.mocked(SmsBlastRepository.findRecent).mock.calls).toEqual([[30]]);
  });

  it('marks every one unread for a member who never opened them', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);
    vi.mocked(SmsBlastRepository.findRecent).mockResolvedValueOnce([blast('b1', AT)]);

    await expect(BoardAnnouncementService.list(viewer)).resolves.toMatchObject([{ unread: true }]);
  });

  it('records the moment a member opened them', async () => {
    await BoardAnnouncementService.markRead(viewer, AT);

    expect(vi.mocked(BoardMemberRepository.markAnnouncementsRead).mock.calls).toEqual([
      [USER_ID, AT],
    ]);
  });
});
