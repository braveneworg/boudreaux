/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardMemberRecord } from '@/lib/types/domain/board-records';
import {
  boardMemberRecord,
  boardRefusalOf,
  boardRuleRefusal,
} from '@/test-utils/board-record-fixtures';

import { BoardStandingService } from './board-standing-service';

// Who moderates the board, as an admin changes it: the action gate decides
// that it is an admin. Who can attach is in `board-standing-service.spec.ts`,
// who is removed in `board-standing-service-removal.spec.ts`.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findByUserId: vi.fn(), setRole: vi.fn() },
}));
vi.mock('@/lib/repositories/board-moderation-repository', () => ({
  BoardModerationRepository: {},
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findRolesByEmail: vi.fn(), findRoleByUsername: vi.fn() },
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

const found = (
  over: { username?: string | null; role?: string | null; banned?: boolean | null } = {}
) => ({
  id: USER_ID,
  username: 'fan',
  role: 'user',
  banned: false,
  ...over,
});

const members = vi.mocked(BoardMemberRepository);
const { findDraftOf, findApprovedByAuthor } = vi.mocked(BoardAttachmentRepository);
const store = vi.mocked(attachmentStore);

/** Stand in for the user a username names, and for their member row. */
const named = (user: ReturnType<typeof found>, member: BoardMemberRecord | null): void => {
  vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(user);
  members.findByUserId.mockResolvedValueOnce(member);
};

describe('BoardStandingService.grantModerator', () => {
  it('makes a user a moderator', async () => {
    vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(found());
    members.findByUserId.mockResolvedValueOnce(null);

    await expect(BoardStandingService.grantModerator({ username: 'fan' })).resolves.toBe('fan');
    expect(vi.mocked(UserRepository.findRoleByUsername).mock.calls).toEqual([['fan']]);
    expect(members.setRole.mock.calls).toEqual([[USER_ID, 'MODERATOR']]);
  });

  it('makes the user an email names a moderator, and answers their username', async () => {
    vi.mocked(UserRepository.findRolesByEmail).mockResolvedValueOnce([found()]);
    members.findByUserId.mockResolvedValueOnce(null);

    await expect(BoardStandingService.grantModerator({ email: 'fan@example.com' })).resolves.toBe(
      'fan'
    );
    expect(vi.mocked(UserRepository.findRolesByEmail).mock.calls).toEqual([['fan@example.com']]);
    expect(members.setRole.mock.calls).toEqual([[USER_ID, 'MODERATOR']]);
  });

  it('refuses an email nobody has', async () => {
    vi.mocked(UserRepository.findRolesByEmail).mockResolvedValueOnce([]);

    await expect(
      boardRefusalOf(BoardStandingService.grantModerator({ email: 'ghost@example.com' }))
    ).resolves.toEqual(boardRuleRefusal('No user has that email.', 'NOT_FOUND'));
    expect(members.setRole).not.toHaveBeenCalled();
  });

  it('refuses a username nobody has', async () => {
    vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(null);

    await expect(
      boardRefusalOf(BoardStandingService.grantModerator({ username: 'ghost' }))
    ).resolves.toEqual(boardRuleRefusal('No user has that username.', 'NOT_FOUND'));
  });

  it('refuses a user an email names who has chosen no username', async () => {
    vi.mocked(UserRepository.findRolesByEmail).mockResolvedValueOnce([found({ username: null })]);
    members.findByUserId.mockResolvedValueOnce(null);

    await expect(
      boardRefusalOf(BoardStandingService.grantModerator({ email: 'fan@example.com' }))
    ).resolves.toEqual(
      boardRuleRefusal('That user has no username yet. Ask them to choose one first.')
    );
    expect(members.setRole).not.toHaveBeenCalled();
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
    named(user, member);

    await expect(
      boardRefusalOf(BoardStandingService.grantModerator({ username: 'fan' }))
    ).resolves.toEqual(boardRuleRefusal(message));
    expect(members.setRole).not.toHaveBeenCalled();
  });
});

describe('BoardStandingService.removeModerator', () => {
  it('returns a moderator to a plain member', async () => {
    named(found(), boardMemberRecord({ role: 'MODERATOR' }));

    await BoardStandingService.removeModerator('fan');

    expect(members.setRole.mock.calls).toEqual([[USER_ID, 'MEMBER']]);
    // The draft module's work is caught and logged: only the read shows it ran.
    expect(findDraftOf.mock.calls).toEqual([[USER_ID]]);
    expect([findApprovedByAuthor.mock.calls, store.unpublish.mock.calls]).toEqual([[], []]);
  });

  it('refuses a user who is not a moderator', async () => {
    vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(found());
    members.findByUserId.mockResolvedValueOnce(null);

    await expect(boardRefusalOf(BoardStandingService.removeModerator('fan'))).resolves.toEqual(
      boardRuleRefusal('That user is not a moderator.')
    );
    expect([members.setRole.mock.calls, findDraftOf.mock.calls]).toEqual([[], []]);
  });
});
