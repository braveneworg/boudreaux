/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type * as BoardMessageFilter from '@/lib/repositories/_internal/board-message-filter';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import { BoardVoteRepository } from '@/lib/repositories/board-vote-repository';
import type { BoardVoteOutcome } from '@/lib/types/domain/board';
import {
  BOARD_BOB,
  BOARD_FIXTURE_NOW,
  BOARD_MEMBER_VIEWER,
  boardFailureOf,
  boardMessageRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardMessageService } from './board-message-service';

vi.mock('server-only', () => ({}));
// The repository is stubbed; the rule for who may see a message is the real
// one, so a change to it reaches these cases.
vi.mock('@/lib/repositories/board-message-repository', async () => {
  const { canSeeBoardMessage } = await vi.importActual<typeof BoardMessageFilter>(
    '@/lib/repositories/_internal/board-message-filter'
  );

  return {
    canSeeBoardMessage,
    BoardMessageRepository: {
      create: vi.fn(),
      findById: vi.fn(),
      findPage: vi.fn(),
      findReplies: vi.fn(),
      countByAuthorSince: vi.fn(),
      search: vi.fn(),
    },
  };
});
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
const bob = BOARD_BOB;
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
  ])('refuses a vote on %s', async (_name, target) => {
    vi.mocked(BoardMessageRepository.findById).mockResolvedValueOnce(target);

    await expect(failureOf(BoardMessageService.vote(viewer, 'm1', -1))).resolves.toEqual({
      code: 'NOT_FOUND',
      message: 'That message is no longer here.',
    });
    expect(BoardVoteRepository.cast).not.toHaveBeenCalled();
  });
});

describe('BoardMessageService.search', () => {
  const found = { ...message('m1'), bodyText: 'A flexi disc', topic: { title: 'Flexi discs' } };
  const NOTHING = { total: 0, rows: [] };

  it('finds messages by their words, their author’s username and what their topic is about', async () => {
    vi.mocked(BoardMemberRepository.findAuthorsByUsernameContaining).mockResolvedValueOnce([bob]);
    vi.mocked(BoardTopicRepository.findIdsAbout).mockResolvedValueOnce(['t7']);
    vi.mocked(BoardMessageRepository.search).mockResolvedValueOnce({ total: 41, rows: [found] });

    const results = await BoardMessageService.search('  flexi ', null);

    expect(results).toMatchObject({
      total: 41,
      rows: [{ id: 'm1', topicTitle: 'Flexi discs', bodyText: 'A flexi disc' }],
    });
    expect(vi.mocked(BoardMemberRepository.findAuthorsByUsernameContaining).mock.calls).toEqual([
      ['flexi'],
    ]);
    expect(vi.mocked(BoardTopicRepository.findIdsAbout).mock.calls).toEqual([['flexi']]);
    expect(vi.mocked(BoardMessageRepository.search).mock.calls).toEqual([
      [{ text: 'flexi', authorIds: ['u2'], topicIds: ['t7'] }, 30],
    ]);
  });

  it('finds only what one member wrote for a term that starts with @', async () => {
    vi.mocked(BoardMemberRepository.findAuthorsByUsernames).mockResolvedValueOnce([bob]);
    vi.mocked(BoardMessageRepository.search).mockResolvedValueOnce({ total: 1, rows: [found] });

    await BoardMessageService.search('@Bob', null);

    expect(vi.mocked(BoardMemberRepository.findAuthorsByUsernames).mock.calls).toEqual([[['Bob']]]);
    expect(vi.mocked(BoardMessageRepository.search).mock.calls).toEqual([[{ authorId: 'u2' }, 30]]);
    expect(BoardTopicRepository.findIdsAbout).not.toHaveBeenCalled();
  });

  it('finds nothing for a username nobody has', async () => {
    vi.mocked(BoardMemberRepository.findAuthorsByUsernames).mockResolvedValueOnce([]);

    await expect(BoardMessageService.search('@nobody', null)).resolves.toEqual(NOTHING);
    expect(BoardMessageRepository.search).not.toHaveBeenCalled();
  });

  it.each([
    ['no words', '   '],
    ['an @ alone', ' @ '],
  ])('finds nothing, and asks nothing, for %s', async (_name, term) => {
    await expect(BoardMessageService.search(term, null)).resolves.toEqual(NOTHING);
    expect(BoardMemberRepository.findAuthorsByUsernames).not.toHaveBeenCalled();
    expect(BoardMemberRepository.findAuthorsByUsernameContaining).not.toHaveBeenCalled();
    expect(BoardMessageRepository.search).not.toHaveBeenCalled();
  });

  describe('for words', () => {
    beforeEach(() => {
      vi.mocked(BoardMemberRepository.findAuthorsByUsernameContaining).mockResolvedValue([]);
      vi.mocked(BoardTopicRepository.findIdsAbout).mockResolvedValue([]);
    });

    it('marks the reader’s own votes on what it finds', async () => {
      vi.mocked(BoardMessageRepository.search).mockResolvedValueOnce({
        total: 2,
        rows: [found, { ...message('m2'), topic: { title: 'Flexi discs' } }],
      });
      vi.mocked(BoardVoteRepository.findByUser).mockResolvedValueOnce([
        { messageId: 'm1', value: 1 },
      ]);

      const results = await BoardMessageService.search('flexi', viewer);

      expect(results.rows).toMatchObject([
        { id: 'm1', myVote: 1 },
        { id: 'm2', myVote: 0 },
      ]);
      expect(vi.mocked(BoardVoteRepository.findByUser).mock.calls).toEqual([['u1', ['m1', 'm2']]]);
    });

    it('reads no votes for a guest', async () => {
      vi.mocked(BoardMessageRepository.search).mockResolvedValueOnce({ total: 1, rows: [found] });

      const results = await BoardMessageService.search('flexi', null);

      expect(results.rows).toMatchObject([{ id: 'm1', myVote: 0 }]);
      expect(BoardVoteRepository.findByUser).not.toHaveBeenCalled();
    });
  });
});
