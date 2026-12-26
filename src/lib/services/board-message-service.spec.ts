/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardVoteRepository } from '@/lib/repositories/board-vote-repository';
import type { BoardVoteOutcome } from '@/lib/types/domain/board';
import { DataError } from '@/lib/types/domain/errors';
import {
  BOARD_FIXTURE_NOW,
  BOARD_MEMBER_VIEWER,
  boardFailureOf,
  boardMessageRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardMessageService } from './board-message-service';

vi.mock('server-only', () => ({}));
// The repository is stubbed; the rule for who may see a message is the real
// one, so a change to it reaches these cases.
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  // No message here holds a picture; those that do are in `board-picture-files.spec.ts`.
  BoardPictureRepository: {
    findByMessageIds: vi.fn(async () => []),
    findApprovedByAuthor: vi.fn(async () => []),
  },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: {
    create: vi.fn(),
    findById: vi.fn(),
    findPage: vi.fn(),
    findReplies: vi.fn(),
    countByAuthorSince: vi.fn(),
    search: vi.fn(),
  },
}));
vi.mock('@/lib/repositories/board-topic-repository', () => ({
  BoardTopicRepository: { findListedById: vi.fn(), findIdsAbout: vi.fn() },
}));
vi.mock('@/lib/repositories/board-vote-repository', () => ({
  BoardVoteRepository: { cast: vi.fn(), findByUser: vi.fn() },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: {
    findAuthorsByUsernames: vi.fn(),
    findAuthorsByUsernameContaining: vi.fn(),
  },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findById: vi.fn(), findByMessageIds: vi.fn(async () => []) },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`) },
}));

const NOW = BOARD_FIXTURE_NOW;
const viewer = BOARD_MEMBER_VIEWER;
const reader = { id: 'u1', isModerator: false };
const message = boardMessageRecord;
const failureOf = boardFailureOf;

describe('BoardMessageService.page', () => {
  it('answers the newest page oldest first, with where the page before it starts', async () => {
    vi.mocked(BoardMessageRepository.findPage).mockResolvedValueOnce([
      message('m3'),
      message('m2'),
      message('m1'),
    ]);
    vi.mocked(BoardVoteRepository.findByUser).mockResolvedValueOnce([
      { messageId: 'm2', value: -1 },
    ]);

    const page = await BoardMessageService.page('t1', viewer, 2);

    expect(page.rows.map(({ id, myVote }) => [id, myVote])).toEqual([
      ['m2', -1],
      ['m3', 0],
    ]);
    expect(page.before).toEqual({ at: '2026-12-17T10:00:02.000Z', id: 'm2' });
    expect(vi.mocked(BoardMessageRepository.findPage).mock.calls).toEqual([
      ['t1', reader, 3, undefined],
    ]);
    expect(vi.mocked(BoardVoteRepository.findByUser).mock.calls).toEqual([['u1', ['m3', 'm2']]]);
  });

  it('takes a stored vote that is neither up nor down for no vote', async () => {
    vi.mocked(BoardMessageRepository.findPage).mockResolvedValueOnce([message('m1')]);
    vi.mocked(BoardVoteRepository.findByUser).mockResolvedValueOnce([
      { messageId: 'm1', value: 7 },
    ]);

    const page = await BoardMessageService.page('t1', viewer, 2);

    expect(page.rows.map(({ myVote }) => myVote)).toEqual([0]);
  });

  it('has no page before it when the read came up short', async () => {
    vi.mocked(BoardMessageRepository.findPage).mockResolvedValueOnce([message('m1')]);

    const cursor = { at: '2026-12-17T10:00:05.000Z', id: 'm5' };
    const page = await BoardMessageService.page('t1', null, 2, cursor);

    expect(page.before).toBeNull();
    expect(vi.mocked(BoardMessageRepository.findPage).mock.calls).toEqual([
      ['t1', null, 3, cursor],
    ]);
    expect(BoardVoteRepository.findByUser).not.toHaveBeenCalled();
  });

  it('sends a hidden thread starter as a placeholder', async () => {
    vi.mocked(BoardMessageRepository.findPage).mockResolvedValueOnce([
      message('m1', { hiddenAt: NOW, replyCount: 2 }),
    ]);

    const { rows } = await BoardMessageService.page('t1', null, 2);

    expect(rows).toMatchObject([
      { id: 'm1', hidden: true, author: null, bodyHtml: '', replyCount: 2 },
    ]);
  });
});

describe('BoardMessageService.replies', () => {
  it('reads the replies under a message, with the reader’s votes', async () => {
    vi.mocked(BoardMessageRepository.findReplies).mockResolvedValueOnce([
      message('m2', { parentId: 'm1' }),
    ]);
    vi.mocked(BoardVoteRepository.findByUser).mockResolvedValueOnce([
      { messageId: 'm2', value: 1 },
    ]);

    const replies = await BoardMessageService.replies('m1', viewer);

    expect(replies.map(({ id, myVote }) => [id, myVote])).toEqual([['m2', 1]]);
    expect(vi.mocked(BoardMessageRepository.findReplies).mock.calls).toEqual([['m1', reader, 100]]);
  });
});

describe('BoardMessageService.vote', () => {
  it('casts a vote on a public message', async () => {
    const outcome: BoardVoteOutcome = { upCount: 1, downCount: 0, myVote: 1 };
    vi.mocked(BoardMessageRepository.findById).mockResolvedValueOnce(message('m1'));
    vi.mocked(BoardVoteRepository.cast).mockResolvedValueOnce(outcome);

    await expect(BoardMessageService.vote(viewer, 'm1', 1)).resolves.toBe(outcome);
    expect(vi.mocked(BoardVoteRepository.cast).mock.calls).toEqual([
      [{ messageId: 'm1', topicId: 't1', userId: 'u1', value: 1 }],
    ]);
  });

  it.each([
    ['one that does not exist', null],
    ['one awaiting approval', message('m1', { status: 'HELD' })],
    ['a hidden one', message('m1', { hiddenAt: NOW })],
    ['a topic’s description', message('m1', { isDescription: true })],
  ])('refuses a vote on %s', async (_name, target) => {
    vi.mocked(BoardMessageRepository.findById).mockResolvedValueOnce(target);

    await expect(failureOf(BoardMessageService.vote(viewer, 'm1', -1))).resolves.toEqual({
      code: 'NOT_FOUND',
      message: 'That message is no longer here.',
    });
    expect(BoardVoteRepository.cast).not.toHaveBeenCalled();
  });

  it('passes on what the vote’s own transaction refused a removed member with', async () => {
    const refusal = new DataError(
      'INVALID_INPUT',
      'You were removed from the message board. You can still read it.'
    );
    vi.mocked(BoardMessageRepository.findById).mockResolvedValueOnce(message('m1'));
    vi.mocked(BoardVoteRepository.cast).mockRejectedValueOnce(refusal);

    await expect(BoardMessageService.vote(viewer, 'm1', 1)).rejects.toBe(refusal);
  });
});
