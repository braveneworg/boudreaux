/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import { boardMemberRecord } from '@/test-utils/board-record-fixtures';

import { BoardModerationService } from './board-moderation-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-moderation-repository', () => ({
  BoardModerationRepository: { findHeld: vi.fn(), decide: vi.fn(), removeMember: vi.fn() },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findByUserId: vi.fn() },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findById: vi.fn() },
}));
// The draft module is the real one: here nobody holds a draft.
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findDraftOf: vi.fn(async () => null) },
}));
// What moderation does to attachments has a spec of its own.
vi.mock('./board-attachment-moderation', () => ({
  boardAttachmentOf: vi.fn(async () => null),
  withBoardAttachmentPublished: vi.fn(async (_attachment: unknown, approve: () => unknown) =>
    approve()
  ),
  discardBoardAttachment: vi.fn(),
  withdrawBoardAttachmentsOf: vi.fn(),
}));
vi.mock('./board-attachment-views', () => ({
  boardAttachmentViewOf: vi.fn(),
  boardAttachmentViewsFor: vi.fn(async () => new Map()),
}));

const NOW = new Date('2026-12-17T12:00:00.000Z');
const bob = { id: 'u2', username: 'bob', email: 'bob@example.com' };

const moderator: BoardViewer = {
  id: 'u1',
  username: 'ann',
  isAdmin: false,
  isModerator: true,
  isRemoved: false,
  attaches: 'freely',
};
const member: BoardViewer = { ...moderator, isModerator: false };

const held = {
  id: 'm1',
  topicId: 't1',
  authorId: 'u2',
  parentId: null,
  bodyHtml: '<p>see www.example.com</p>',
  bodyText: 'see www.example.com',
  hasLink: true,
  status: 'HELD' as const,
  decidedAt: null,
  decidedBy: null,
  hiddenAt: null,
  upCount: 0,
  downCount: 0,
  replyCount: 0,
  createdAt: NOW,
  updatedAt: NOW,
  author: bob,
};

const failureOf = async (
  promise: Promise<unknown>
): Promise<{ name?: string; code?: string; message?: string }> =>
  promise.then(
    () => ({}),
    ({ name, code, message }: { name?: string; code?: string; message?: string }) => ({
      name,
      ...(code !== undefined && { code }),
      message,
    })
  );

const FORBIDDEN = { name: 'BoardForbiddenError', message: 'Unauthorized' };

describe('BoardModerationService.held', () => {
  it('lists the messages awaiting approval for a moderator', async () => {
    vi.mocked(BoardModerationRepository.findHeld).mockResolvedValueOnce([
      { ...held, topic: { title: 'Flexi discs' } },
    ]);

    await expect(BoardModerationService.held(moderator)).resolves.toMatchObject([
      { id: 'm1', status: 'HELD', topicTitle: 'Flexi discs' },
    ]);
    expect(vi.mocked(BoardModerationRepository.findHeld).mock.calls).toEqual([[50]]);
  });

  it('refuses anyone else', async () => {
    await expect(failureOf(BoardModerationService.held(member))).resolves.toEqual(FORBIDDEN);
    expect(BoardModerationRepository.findHeld).not.toHaveBeenCalled();
  });
});

describe('BoardModerationService.decide', () => {
  it('records who approved a held message, and when', async () => {
    vi.mocked(BoardModerationRepository.decide).mockResolvedValueOnce({
      ...held,
      status: 'APPROVED',
    });

    await expect(
      BoardModerationService.decide(moderator, 'm1', 'APPROVED', NOW)
    ).resolves.toMatchObject({ id: 'm1', status: 'APPROVED' });
    expect(vi.mocked(BoardModerationRepository.decide).mock.calls).toEqual([
      ['m1', { status: 'APPROVED', decidedBy: 'u1', decidedAt: NOW }],
    ]);
  });

  it('says so when someone else decided first', async () => {
    vi.mocked(BoardModerationRepository.decide).mockResolvedValueOnce(null);

    await expect(
      failureOf(BoardModerationService.decide(moderator, 'm1', 'REMOVED', NOW))
    ).resolves.toEqual({
      name: 'BoardRuleError',
      code: 'NOT_FOUND',
      message: 'That message is not awaiting approval any more.',
    });
  });

  it('refuses anyone but a moderator', async () => {
    await expect(
      failureOf(BoardModerationService.decide(member, 'm1', 'APPROVED', NOW))
    ).resolves.toEqual(FORBIDDEN);
    expect(BoardModerationRepository.decide).not.toHaveBeenCalled();
  });
});

describe('BoardModerationService.kick', () => {
  const target = (role: string | null = 'user'): void => {
    vi.mocked(UserRepository.findById).mockResolvedValueOnce({ id: 'u2', role } as never);
  };

  it('removes a member from the board, in the moderator’s name', async () => {
    target();
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);

    await expect(BoardModerationService.kick(moderator, 'u2', NOW)).resolves.toBeUndefined();
    expect(vi.mocked(BoardModerationRepository.removeMember).mock.calls).toEqual([
      ['u2', 'u1', NOW],
    ]);
    // The draft module's work is caught and logged: only the read shows it ran.
    expect(vi.mocked(BoardAttachmentRepository.findDraftOf).mock.calls).toEqual([['u2']]);
  });

  it('refuses anyone but a moderator', async () => {
    await expect(failureOf(BoardModerationService.kick(member, 'u2', NOW))).resolves.toEqual(
      FORBIDDEN
    );
    expect(UserRepository.findById).not.toHaveBeenCalled();
  });

  it('refuses a moderator removing themselves', async () => {
    await expect(failureOf(BoardModerationService.kick(moderator, 'u1', NOW))).resolves.toEqual({
      name: 'BoardRuleError',
      code: 'INVALID_INPUT',
      message: 'You can’t remove yourself from the board.',
    });
  });

  it('refuses a user who does not exist', async () => {
    vi.mocked(UserRepository.findById).mockResolvedValueOnce(null);

    await expect(failureOf(BoardModerationService.kick(moderator, 'u2', NOW))).resolves.toEqual({
      name: 'BoardRuleError',
      code: 'NOT_FOUND',
      message: 'That member is no longer here.',
    });
  });

  it('refuses to remove an admin, and says it is because they are one', async () => {
    target('admin');
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);

    await expect(failureOf(BoardModerationService.kick(moderator, 'u2', NOW))).resolves.toEqual({
      name: 'BoardRuleError',
      code: 'INVALID_INPUT',
      message: 'An admin can’t be removed from the board.',
    });
    expect(BoardModerationRepository.removeMember).not.toHaveBeenCalled();
  });

  it('refuses to remove another moderator', async () => {
    target();
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ role: 'MODERATOR' })
    );

    await expect(
      failureOf(BoardModerationService.kick(moderator, 'u2', NOW))
    ).resolves.toMatchObject({ code: 'INVALID_INPUT' });
    expect(BoardModerationRepository.removeMember).not.toHaveBeenCalled();
  });

  // Removed outranks the rest: one who is removed is neither an admin nor a
  // moderator to the board, so removing them again is what it is for any
  // removed member, and changes nothing.
  it.each([
    ['an admin by their site role', 'admin', boardMemberRecord({ removedAt: NOW })],
    ['a moderator by their row', 'user', boardMemberRecord({ role: 'MODERATOR', removedAt: NOW })],
  ])('removes again a removed member who is %s', async (_who, role, row) => {
    target(role);
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(row);

    await expect(BoardModerationService.kick(moderator, 'u2', NOW)).resolves.toBeUndefined();
    expect(vi.mocked(BoardModerationRepository.removeMember).mock.calls).toEqual([
      ['u2', 'u1', NOW],
    ]);
  });
});
