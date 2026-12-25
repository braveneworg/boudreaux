/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import {
  BOARD_MEMBER_VIEWER,
  boardMemberRecord,
  boardRefusalOf,
  boardRuleRefusal,
} from '@/test-utils/board-record-fixtures';

import { BoardForbiddenError } from './board-rules';
import { BoardStandingService } from './board-standing-service';

// Who can attach, as a moderator and an admin change it. Who moderates is
// in `board-standing-service-moderators.spec.ts`, who is removed in
// `board-standing-service-removal.spec.ts`.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: {
    findByUserId: vi.fn(),
    allowAttaching: vi.fn(),
    disallowAttaching: vi.fn(),
    setAttachExempt: vi.fn(),
  },
}));
vi.mock('@/lib/repositories/board-moderation-repository', () => ({
  BoardModerationRepository: {},
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findRoleByUsername: vi.fn() },
}));
// The draft module is the real one: here nobody holds a draft. What a change
// does to one is in `board-attachment-holder-transitions.spec.ts`.
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: {
    findDraftOf: vi.fn(async () => null),
    findApprovedByAuthor: vi.fn(async () => []),
  },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({ BoardMessageRepository: {} }));
// Only a removal takes a member's files off the CDN: a leave or a role taken
// back leaves what they posted where it is. The attachment files module is
// the real one: a file it took off would show in this stand-in.
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { unpublish: vi.fn() },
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

const leave = { attachAllowedAt: AT, attachAllowedBy: 'u9' };
const allowed = boardMemberRecord(leave);
const members = vi.mocked(BoardMemberRepository);
const { findDraftOf, findApprovedByAuthor } = vi.mocked(BoardAttachmentRepository);
const store = vi.mocked(attachmentStore);

/** Stand in for the user a username names, and for their member row. */
const named = (user: ReturnType<typeof found> | null, member = boardMemberRecord()): void => {
  vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(user);
  members.findByUserId.mockResolvedValueOnce(member);
};

describe('BoardStandingService.allowAttaching', () => {
  it('lets a member attach, recording which moderator let them and when', async () => {
    named(found(), boardMemberRecord());

    await BoardStandingService.allowAttaching(MODERATOR, 'fan', NOW);

    expect(members.allowAttaching.mock.calls).toEqual([[USER_ID, MODERATOR.id, NOW]]);
  });

  it('lets a user who has no member row yet attach', async () => {
    vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(found());
    members.findByUserId.mockResolvedValueOnce(null);

    await BoardStandingService.allowAttaching(MODERATOR, 'fan', NOW);

    expect(members.allowAttaching).toHaveBeenCalledTimes(1);
  });

  it('refuses a member who is not a moderator', async () => {
    await expect(
      BoardStandingService.allowAttaching(BOARD_MEMBER_VIEWER, 'fan', NOW)
    ).rejects.toBeInstanceOf(BoardForbiddenError);
    expect(UserRepository.findRoleByUsername).not.toHaveBeenCalled();
  });

  it('refuses a username nobody has', async () => {
    vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(null);

    await expect(
      boardRefusalOf(BoardStandingService.allowAttaching(MODERATOR, 'nobody', NOW))
    ).resolves.toEqual(boardRuleRefusal('No user has that username.', 'NOT_FOUND'));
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
    [
      'a member exempt from approval',
      found(),
      boardMemberRecord({ ...leave, attachExemptAt: AT }),
      'That user can already attach.',
    ],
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
      boardRefusalOf(BoardStandingService.allowAttaching(MODERATOR, 'fan', NOW))
    ).resolves.toEqual(boardRuleRefusal(message));
    expect(members.allowAttaching).not.toHaveBeenCalled();
  });
});

describe('BoardStandingService.disallowAttaching', () => {
  it('takes a member’s leave to attach back', async () => {
    named(found(), allowed);

    await BoardStandingService.disallowAttaching(MODERATOR, 'fan');

    expect(members.disallowAttaching.mock.calls).toEqual([[USER_ID]]);
    // The draft module's work is caught and logged: only the read shows it ran.
    expect(findDraftOf.mock.calls).toEqual([[USER_ID]]);
    expect([findApprovedByAuthor.mock.calls, store.unpublish.mock.calls]).toEqual([[], []]);
  });

  // Taking back asks what the row holds, not the standing: a leave that
  // decides nothing while something outranks it is still there to take.
  it.each([
    ['a board moderator', found(), boardMemberRecord({ role: 'MODERATOR', ...leave })],
    ['a removed member', found(), boardMemberRecord({ removedAt: AT, ...leave })],
    ['an admin', found({ role: 'admin' }), allowed],
  ])('takes back the leave on the row of %s', async (_who, user, member) => {
    named(user, member);

    await BoardStandingService.disallowAttaching(MODERATOR, 'fan');

    expect(members.disallowAttaching.mock.calls).toEqual([[USER_ID]]);
  });

  it('refuses a member who is not a moderator', async () => {
    await expect(
      BoardStandingService.disallowAttaching(BOARD_MEMBER_VIEWER, 'fan')
    ).rejects.toBeInstanceOf(BoardForbiddenError);
    expect(UserRepository.findRoleByUsername).not.toHaveBeenCalled();
  });

  it.each([
    ['a member no moderator let attach', boardMemberRecord()],
    ['a user with no member row', null],
  ])('refuses %s', async (_who, member) => {
    vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(found());
    members.findByUserId.mockResolvedValueOnce(member);

    await expect(
      boardRefusalOf(BoardStandingService.disallowAttaching(MODERATOR, 'fan'))
    ).resolves.toEqual(boardRuleRefusal('No moderator has let that user attach.'));
    expect([members.disallowAttaching.mock.calls, findDraftOf.mock.calls]).toEqual([[], []]);
  });
});

describe('BoardStandingService.setAttachExempt', () => {
  it('exempts a member’s attachments from approval, recording which admin and when', async () => {
    named(found(), allowed);

    await BoardStandingService.setAttachExempt(ADMIN, 'fan', true, NOW);

    expect(members.setAttachExempt.mock.calls).toEqual([[USER_ID, { by: ADMIN.id, at: NOW }]]);
  });

  it('stops exempting a member', async () => {
    named(found(), { ...allowed, attachExemptAt: AT });

    await BoardStandingService.setAttachExempt(ADMIN, 'fan', false, NOW);

    expect(members.setAttachExempt.mock.calls).toEqual([[USER_ID, null]]);
  });

  it.each([
    ['a moderator who is not an admin', MODERATOR],
    // Removed outranks the rest: a removed member moderates nothing, admin or not.
    [
      'an admin who was removed from the board',
      { ...ADMIN, isModerator: false, isRemoved: true, attaches: 'never' as const },
    ],
  ])('refuses %s', async (_who, viewer) => {
    await expect(
      BoardStandingService.setAttachExempt(viewer, 'fan', true, NOW)
    ).rejects.toBeInstanceOf(BoardForbiddenError);
    expect(UserRepository.findRoleByUsername).not.toHaveBeenCalled();
  });

  it('refuses a member no moderator let attach', async () => {
    named(found(), boardMemberRecord());

    await expect(
      boardRefusalOf(BoardStandingService.setAttachExempt(ADMIN, 'fan', true, NOW))
    ).resolves.toEqual(boardRuleRefusal('Let that user attach first.'));
    expect(members.setAttachExempt).not.toHaveBeenCalled();
  });
});
