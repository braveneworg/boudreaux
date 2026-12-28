/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import type { BoardMemberRecord } from '@/lib/types/domain/board-records';
import {
  BOARD_MEMBER_VIEWER,
  boardAttachmentRecord,
  boardMemberRecord,
  boardRefusalOf,
  boardRuleRefusal,
} from '@/test-utils/board-record-fixtures';

import { BoardForbiddenError } from './board-rules';
import { BoardStandingService } from './board-standing-service';

// Who is removed from the board, as a moderator removes them and lets
// them back. Who can attach is in `board-standing-service.spec.ts`,
// who moderates in `board-standing-service-moderators.spec.ts`.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  // No message here holds a picture; those that do are in `board-picture-files.spec.ts`.
  BoardPictureRepository: {
    findByMessageIds: vi.fn(async () => []),
    findApprovedByAuthor: vi.fn(async () => []),
  },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findByUserId: vi.fn() },
}));
vi.mock('@/lib/repositories/board-moderation-repository', () => ({
  BoardModerationRepository: { removeMember: vi.fn(), restoreMember: vi.fn() },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findById: vi.fn() },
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
// The attachment files module is the real one too, over this stand-in for
// the file store. What it does when a write or the file store fails is in
// `board-attachment-files-members.spec.ts`.
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publish: vi.fn(async () => undefined),
    unpublish: vi.fn(async () => undefined),
  },
}));

const USER_ID = 'a'.repeat(24);
const COPY_KEY = `copies/${USER_ID}/one/copy.mp3`;
/** The attachment of an approved message of the member's. */
const posted = boardAttachmentRecord({
  id: 'one',
  messageId: 'm-one',
  copyKey: COPY_KEY,
  reencodeStatus: 'succeeded',
});
const AT = new Date('2026-12-10T00:00:00.000Z');
const NOW = new Date('2026-12-17T12:00:00.000Z');

const MODERATOR: BoardViewer = {
  ...BOARD_MEMBER_VIEWER,
  id: 'u1',
  isModerator: true,
  attaches: 'freely',
};

const members = vi.mocked(BoardMemberRepository);
const moderation = vi.mocked(BoardModerationRepository);
const { findDraftOf, findApprovedByAuthor } = vi.mocked(BoardAttachmentRepository);
const store = vi.mocked(attachmentStore);

/** Stand in for the stored user an id names, and for their member row. */
const stored = (
  role: string | null,
  member: BoardMemberRecord | null = boardMemberRecord()
): void => {
  // Safe: standing reads the role of a user, and nothing else of them.
  vi.mocked(UserRepository.findById).mockResolvedValueOnce({ id: USER_ID, role } as never);
  members.findByUserId.mockResolvedValueOnce(member);
};

describe('BoardStandingService.restoreMember', () => {
  it.each([
    ['a member who is not a moderator', BOARD_MEMBER_VIEWER],
    // Removed outranks the rest: a removed member moderates nothing, admin or not.
    [
      'an admin who was removed from the board',
      { ...BOARD_MEMBER_VIEWER, isAdmin: true, isRemoved: true },
    ],
  ])('refuses %s', async (_who, viewer) => {
    await expect(BoardStandingService.restoreMember(viewer, USER_ID)).rejects.toBeInstanceOf(
      BoardForbiddenError
    );
    expect([members.findByUserId.mock.calls, moderation.restoreMember.mock.calls]).toEqual([
      [],
      [],
    ]);
  });

  it('lets a removed member back', async () => {
    members.findByUserId.mockResolvedValueOnce(boardMemberRecord({ removedAt: AT }));

    await BoardStandingService.restoreMember(MODERATOR, USER_ID);

    expect(moderation.restoreMember.mock.calls).toEqual([[USER_ID]]);
  });

  it('shows their messages again only with their attachments back on the CDN', async () => {
    members.findByUserId.mockResolvedValueOnce(boardMemberRecord({ removedAt: AT }));
    findApprovedByAuthor.mockResolvedValueOnce([posted]);

    await BoardStandingService.restoreMember(MODERATOR, USER_ID);

    expect([
      findApprovedByAuthor.mock.calls,
      store.publish.mock.calls,
      moderation.restoreMember.mock.calls,
    ]).toEqual([[[USER_ID]], [[[COPY_KEY]]], [[USER_ID]]]);
  });

  it('lets nobody back whose attachments could not be put back on the CDN', async () => {
    members.findByUserId.mockResolvedValueOnce(boardMemberRecord({ removedAt: AT }));
    findApprovedByAuthor.mockResolvedValueOnce([posted]);
    store.publish.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(BoardStandingService.restoreMember(MODERATOR, USER_ID)).rejects.toThrow(
      'S3 is down'
    );
    expect(moderation.restoreMember.mock.calls).toEqual([]);
  });

  it.each([
    ['a member who is not removed', boardMemberRecord()],
    ['a user with no member row', null],
  ])('refuses %s', async (_name, member) => {
    members.findByUserId.mockResolvedValueOnce(member);

    await expect(
      boardRefusalOf(BoardStandingService.restoreMember(MODERATOR, USER_ID))
    ).resolves.toEqual(boardRuleRefusal('That member is not removed from the board.'));
    expect(moderation.restoreMember).not.toHaveBeenCalled();
  });
});

describe('BoardStandingService.removeMember', () => {
  it('removes a member who has no member row yet, in the moderator’s name', async () => {
    stored('user', null);

    await expect(
      BoardStandingService.removeMember(MODERATOR, USER_ID, NOW)
    ).resolves.toBeUndefined();
    expect(moderation.removeMember.mock.calls).toEqual([[USER_ID, 'u1', NOW]]);
  });

  it('takes their files off the CDN and discards their draft', async () => {
    stored('user');
    findApprovedByAuthor.mockResolvedValueOnce([posted]);

    await BoardStandingService.removeMember(MODERATOR, USER_ID, NOW);

    expect([findApprovedByAuthor.mock.calls, store.unpublish.mock.calls]).toEqual([
      [[USER_ID]],
      [[[COPY_KEY]]],
    ]);
    // The draft module's work is caught and logged: only the read shows it ran.
    expect(findDraftOf.mock.calls).toEqual([[USER_ID]]);
  });

  it('refuses anyone but a moderator', async () => {
    await expect(
      boardRefusalOf(BoardStandingService.removeMember(BOARD_MEMBER_VIEWER, USER_ID, NOW))
    ).resolves.toEqual({ name: 'BoardForbiddenError', message: 'Unauthorized' });
    expect(UserRepository.findById).not.toHaveBeenCalled();
  });

  it('refuses a moderator removing themselves', async () => {
    await expect(
      boardRefusalOf(BoardStandingService.removeMember(MODERATOR, 'u1', NOW))
    ).resolves.toEqual(boardRuleRefusal('You can’t remove yourself from the board.'));
    expect(UserRepository.findById).not.toHaveBeenCalled();
  });

  it('refuses a user who does not exist', async () => {
    vi.mocked(UserRepository.findById).mockResolvedValueOnce(null);

    await expect(
      boardRefusalOf(BoardStandingService.removeMember(MODERATOR, USER_ID, NOW))
    ).resolves.toEqual(boardRuleRefusal('That member is no longer here.', 'NOT_FOUND'));
  });

  it.each([
    ['an admin', 'admin', boardMemberRecord(), 'An admin can’t be removed from the board.'],
    [
      'another moderator',
      'user',
      boardMemberRecord({ role: 'MODERATOR' }),
      'A moderator can’t be removed from the board. An admin has to take the role away first.',
    ],
  ])(
    'refuses to remove %s, and touches no file or draft of theirs',
    async (_who, role, row, message) => {
      stored(role, row);

      await expect(
        boardRefusalOf(BoardStandingService.removeMember(MODERATOR, USER_ID, NOW))
      ).resolves.toEqual(boardRuleRefusal(message));
      expect([
        moderation.removeMember.mock.calls,
        findApprovedByAuthor.mock.calls,
        store.unpublish.mock.calls,
        findDraftOf.mock.calls,
      ]).toEqual([[], [], [], []]);
    }
  );

  // Removed outranks the rest: one who is removed is neither an admin nor a
  // moderator to the board, so removing them again is what it is for any
  // removed member: the removal runs anew.
  it.each([
    ['an admin by their site role', 'admin', boardMemberRecord({ removedAt: AT })],
    ['a moderator by their row', 'user', boardMemberRecord({ role: 'MODERATOR', removedAt: AT })],
  ])('removes again a removed member who is %s', async (_who, role, row) => {
    stored(role, row);

    await expect(
      BoardStandingService.removeMember(MODERATOR, USER_ID, NOW)
    ).resolves.toBeUndefined();
    expect(moderation.removeMember.mock.calls).toEqual([[USER_ID, 'u1', NOW]]);
  });
});
