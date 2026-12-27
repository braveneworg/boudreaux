/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import type { BoardViewer } from '@/lib/types/domain/board';

import { BoardModerationService } from './board-moderation-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  // No message here holds a picture; those that do are in `board-picture-files.spec.ts`.
  BoardPictureRepository: {
    findByMessageIds: vi.fn(async () => []),
    findApprovedByAuthor: vi.fn(async () => []),
  },
}));
vi.mock('@/lib/repositories/board-moderation-repository', () => ({
  BoardModerationRepository: { findHeld: vi.fn(), decide: vi.fn() },
}));
// Here no message carries an attachment: what a decision does to one is in
// `board-moderation-attachments.spec.ts`. Removing a member is
// `BoardStandingService`'s, in `board-standing-service-removal.spec.ts`.
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findByMessageIds: vi.fn(async () => []) },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({ BoardMessageRepository: {} }));
vi.mock('@/lib/repositories/board-member-repository', () => ({ BoardMemberRepository: {} }));
vi.mock('@/lib/services/submission-attachment-store', () => ({ attachmentStore: {} }));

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
  archivedAt: null,
  archivedBy: null,
  threadArchivedAt: null,
  topicArchivedAt: null,
  upCount: 0,
  downCount: 0,
  replyCount: 0,
  isDescription: false,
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
