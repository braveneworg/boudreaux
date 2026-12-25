/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import {
  BOARD_MEMBER_VIEWER,
  boardFailureOf,
  boardMemberRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardAttachingService } from './board-attaching-service';
import { BoardForbiddenError } from './board-rules';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: {
    findByUserId: vi.fn(),
    findAllowedToAttach: vi.fn(),
    allowAttaching: vi.fn(),
    disallowAttaching: vi.fn(),
    setAttachExempt: vi.fn(),
  },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findRoleByUsername: vi.fn() },
}));
// The draft module is the real one: here nobody holds a draft. What a change
// does to one is in `board-attachment-holder-transitions.spec.ts`.
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findDraftOf: vi.fn(async () => null) },
}));

const USER_ID = 'a'.repeat(24);
const AT = new Date('2026-12-10T00:00:00.000Z');
const NOW = new Date('2026-12-19T08:00:00.000Z');

const MODERATOR: BoardViewer = { ...BOARD_MEMBER_VIEWER, isModerator: true, attaches: 'freely' };
const ADMIN: BoardViewer = { ...MODERATOR, isAdmin: true };

const found = (over: { role?: string | null; banned?: boolean | null } = {}) => ({
  id: USER_ID,
  username: 'fan',
  role: 'user',
  banned: false,
  ...over,
});

const allowed = boardMemberRecord({ attachAllowedAt: AT, attachAllowedBy: 'u9' });
const { findDraftOf } = vi.mocked(BoardAttachmentRepository);

/** Stand in for the user a username names, and for their member row. */
const named = (user: ReturnType<typeof found> | null, member = boardMemberRecord()): void => {
  vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(user);
  vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(member);
};

describe('BoardAttachingService.list', () => {
  it('lists the members who may attach, saying who is exempt, without their email', async () => {
    vi.mocked(BoardMemberRepository.findAllowedToAttach).mockResolvedValueOnce([
      { ...allowed, user: { username: 'fan', role: 'user' } },
      { ...allowed, attachExemptAt: AT, user: { username: null, role: null } },
    ]);

    await expect(BoardAttachingService.list(MODERATOR)).resolves.toEqual([
      { userId: USER_ID, username: 'fan', exempt: false },
      { userId: USER_ID, username: null, exempt: true },
    ]);
  });

  it.each([
    ['was made a moderator since', { role: 'MODERATOR' as const }, 'user'],
    ['was removed from the board since', { removedAt: AT }, 'user'],
    ['is an admin now', {}, 'admin'],
  ])('leaves out a member who %s, whose leave decides nothing', async (_what, member, role) => {
    vi.mocked(BoardMemberRepository.findAllowedToAttach).mockResolvedValueOnce([
      { ...allowed, ...member, user: { username: 'fan', role } },
    ]);

    await expect(BoardAttachingService.list(MODERATOR)).resolves.toEqual([]);
  });

  it('refuses a member who is not a moderator', async () => {
    await expect(BoardAttachingService.list(BOARD_MEMBER_VIEWER)).rejects.toBeInstanceOf(
      BoardForbiddenError
    );
    expect(BoardMemberRepository.findAllowedToAttach).not.toHaveBeenCalled();
  });
});

describe('BoardAttachingService.allow', () => {
  it('lets a member attach, recording which moderator let them and when', async () => {
    named(found(), boardMemberRecord());

    await BoardAttachingService.allow(MODERATOR, 'fan', NOW);

    expect(vi.mocked(BoardMemberRepository.allowAttaching).mock.calls).toEqual([
      [USER_ID, MODERATOR.id, NOW],
    ]);
  });

  it('lets a user who has no member row yet attach', async () => {
    vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(found());
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);

    await BoardAttachingService.allow(MODERATOR, 'fan', NOW);

    expect(BoardMemberRepository.allowAttaching).toHaveBeenCalledTimes(1);
  });

  it('refuses a member who is not a moderator', async () => {
    await expect(
      BoardAttachingService.allow(BOARD_MEMBER_VIEWER, 'fan', NOW)
    ).rejects.toBeInstanceOf(BoardForbiddenError);
    expect(UserRepository.findRoleByUsername).not.toHaveBeenCalled();
  });

  it('refuses a username nobody has', async () => {
    vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(null);

    await expect(
      boardFailureOf(BoardAttachingService.allow(MODERATOR, 'nobody', NOW))
    ).resolves.toEqual({
      code: 'NOT_FOUND',
      message: 'No user has that username.',
    });
  });

  it.each([
    [
      'a suspended account',
      found({ banned: true }),
      boardMemberRecord(),
      'That account is suspended, so it cannot be let attach.',
    ],
    [
      'an admin',
      found({ role: 'admin' }),
      boardMemberRecord(),
      'That user is an admin, who can already attach.',
    ],
    [
      'a member removed from the board',
      found(),
      boardMemberRecord({ removedAt: AT }),
      'That user was removed from the board. An admin has to let them back first.',
    ],
    [
      'a moderator',
      found(),
      boardMemberRecord({ role: 'MODERATOR' }),
      'That user is a moderator, who can already attach.',
    ],
    ['a member who may attach already', found(), allowed, 'That user can already attach.'],
    // Removed outranks the rest: a removed member attaches nothing, admin or not.
    [
      'a removed member as removed, though an admin by their site role',
      found({ role: 'admin' }),
      boardMemberRecord({ removedAt: AT }),
      'That user was removed from the board. An admin has to let them back first.',
    ],
  ])('refuses %s', async (_name, user, member, message) => {
    named(user, member);

    await expect(
      boardFailureOf(BoardAttachingService.allow(MODERATOR, 'fan', NOW))
    ).resolves.toEqual({
      code: 'INVALID_INPUT',
      message,
    });
    expect(BoardMemberRepository.allowAttaching).not.toHaveBeenCalled();
  });
});

describe('BoardAttachingService.disallow', () => {
  it('takes a member’s leave to attach back', async () => {
    named(found(), allowed);

    await BoardAttachingService.disallow(MODERATOR, 'fan');

    expect(vi.mocked(BoardMemberRepository.disallowAttaching).mock.calls).toEqual([[USER_ID]]);
    // The draft module's work is caught and logged: only the read shows it ran.
    expect(findDraftOf.mock.calls).toEqual([[USER_ID]]);
  });

  it('refuses a member who is not a moderator', async () => {
    await expect(BoardAttachingService.disallow(BOARD_MEMBER_VIEWER, 'fan')).rejects.toBeInstanceOf(
      BoardForbiddenError
    );
    expect(UserRepository.findRoleByUsername).not.toHaveBeenCalled();
  });

  it('refuses a member no moderator let attach', async () => {
    named(found(), boardMemberRecord());

    await expect(boardFailureOf(BoardAttachingService.disallow(MODERATOR, 'fan'))).resolves.toEqual(
      {
        code: 'INVALID_INPUT',
        message: 'No moderator has let that user attach.',
      }
    );
    expect([
      vi.mocked(BoardMemberRepository.disallowAttaching).mock.calls,
      findDraftOf.mock.calls,
    ]).toEqual([[], []]);
  });
});

describe('BoardAttachingService.setExempt', () => {
  it('exempts a member’s attachments from approval, recording which admin and when', async () => {
    named(found(), allowed);

    await BoardAttachingService.setExempt(ADMIN, 'fan', true, NOW);

    expect(vi.mocked(BoardMemberRepository.setAttachExempt).mock.calls).toEqual([
      [USER_ID, { by: ADMIN.id, at: NOW }],
    ]);
  });

  it('stops exempting a member', async () => {
    named(found(), { ...allowed, attachExemptAt: AT });

    await BoardAttachingService.setExempt(ADMIN, 'fan', false, NOW);

    expect(vi.mocked(BoardMemberRepository.setAttachExempt).mock.calls).toEqual([[USER_ID, null]]);
  });

  it('refuses a moderator who is not an admin', async () => {
    await expect(
      BoardAttachingService.setExempt(MODERATOR, 'fan', true, NOW)
    ).rejects.toBeInstanceOf(BoardForbiddenError);
    expect(UserRepository.findRoleByUsername).not.toHaveBeenCalled();
  });

  // Removed outranks the rest: a removed member moderates nothing, admin or not.
  it('refuses an admin who was removed from the board', async () => {
    const removedAdmin: BoardViewer = {
      ...ADMIN,
      isModerator: false,
      isRemoved: true,
      attaches: 'never',
    };

    await expect(
      BoardAttachingService.setExempt(removedAdmin, 'fan', true, NOW)
    ).rejects.toBeInstanceOf(BoardForbiddenError);
    expect(UserRepository.findRoleByUsername).not.toHaveBeenCalled();
  });

  it('refuses a member no moderator let attach', async () => {
    named(found(), boardMemberRecord());

    await expect(
      boardFailureOf(BoardAttachingService.setExempt(ADMIN, 'fan', true, NOW))
    ).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'Let that user attach first.',
    });
    expect(BoardMemberRepository.setAttachExempt).not.toHaveBeenCalled();
  });
});
