/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type * as BoardWhere from '@/lib/repositories/_internal/board-where';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardVoteRepository } from '@/lib/repositories/board-vote-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import type { BoardMessageWithAuthorRecord } from '@/lib/types/domain/board-records';

import { BoardMessageService } from './board-message-service';

vi.mock('server-only', () => ({}));
// The repository is stubbed; the rule for who may see a message is the real
// one, so a change to it reaches these cases.
vi.mock('@/lib/repositories/board-message-repository', async () => {
  const { canSeeBoardMessage } = await vi.importActual<typeof BoardWhere>(
    '@/lib/repositories/_internal/board-where'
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
  BoardTopicRepository: { findListedById: vi.fn() },
}));
vi.mock('@/lib/repositories/board-vote-repository', () => ({
  BoardVoteRepository: { cast: vi.fn(), findByUser: vi.fn() },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findAuthorsByUsernames: vi.fn() },
}));

const NOW = new Date('2026-12-17T12:00:00.000Z');
const bob = { id: 'u2', username: 'bob', email: 'bob@example.com' };

const viewer: BoardViewer = {
  id: 'u1',
  username: 'ann',
  isAdmin: false,
  isModerator: false,
  isRemoved: false,
};
const reader = { id: 'u1', isModerator: false };

const message = (
  id: string,
  over: Partial<BoardMessageWithAuthorRecord> = {}
): BoardMessageWithAuthorRecord => ({
  id,
  topicId: 't1',
  authorId: 'u2',
  parentId: null,
  bodyHtml: `<p>${id}</p>`,
  bodyText: id,
  hasLink: false,
  status: 'APPROVED',
  decidedAt: null,
  decidedBy: null,
  hiddenAt: null,
  upCount: 0,
  downCount: 0,
  replyCount: 0,
  createdAt: new Date(`2026-12-17T10:00:0${id.slice(-1)}.000Z`),
  updatedAt: NOW,
  author: bob,
  ...over,
});

const failureOf = async (
  promise: Promise<unknown>
): Promise<{ code?: string; message?: string; field?: string }> =>
  promise.then(
    () => ({}),
    ({ code, message: text, field }: { code?: string; message?: string; field?: string }) => ({
      code,
      message: text,
      ...(field !== undefined && { field }),
    })
  );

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
    const outcome = { upCount: 1, downCount: 0, myVote: 1 };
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
  const found = { ...message('m1'), topic: { title: 'Flexi discs' } };

  it('finds messages by their words', async () => {
    vi.mocked(BoardMessageRepository.search).mockResolvedValueOnce([found]);

    const results = await BoardMessageService.search('  flexi ', null);

    expect(results).toMatchObject([{ id: 'm1', topicTitle: 'Flexi discs' }]);
    expect(vi.mocked(BoardMessageRepository.search).mock.calls).toEqual([[{ text: 'flexi' }, 30]]);
  });

  it('finds what one member wrote for a term that starts with @', async () => {
    vi.mocked(BoardMemberRepository.findAuthorsByUsernames).mockResolvedValueOnce([bob]);
    vi.mocked(BoardMessageRepository.search).mockResolvedValueOnce([found]);

    await BoardMessageService.search('@Bob', null);

    expect(vi.mocked(BoardMemberRepository.findAuthorsByUsernames).mock.calls).toEqual([[['Bob']]]);
    expect(vi.mocked(BoardMessageRepository.search).mock.calls).toEqual([[{ authorId: 'u2' }, 30]]);
  });

  it('finds nothing for a username nobody has', async () => {
    vi.mocked(BoardMemberRepository.findAuthorsByUsernames).mockResolvedValueOnce([]);

    await expect(BoardMessageService.search('@nobody', null)).resolves.toEqual([]);
    expect(BoardMessageRepository.search).not.toHaveBeenCalled();
  });

  it.each([
    ['no words', '   '],
    ['an @ alone', ' @ '],
  ])('finds nothing, and asks nothing, for %s', async (_name, term) => {
    await expect(BoardMessageService.search(term, null)).resolves.toEqual([]);
    expect(BoardMemberRepository.findAuthorsByUsernames).not.toHaveBeenCalled();
    expect(BoardMessageRepository.search).not.toHaveBeenCalled();
  });

  it('marks the reader’s own votes on what it finds', async () => {
    vi.mocked(BoardMessageRepository.search).mockResolvedValueOnce([
      found,
      { ...message('m2'), topic: { title: 'Flexi discs' } },
    ]);
    vi.mocked(BoardVoteRepository.findByUser).mockResolvedValueOnce([
      { messageId: 'm1', value: 1 },
    ]);

    const results = await BoardMessageService.search('flexi', viewer);

    expect(results).toMatchObject([
      { id: 'm1', myVote: 1 },
      { id: 'm2', myVote: 0 },
    ]);
    expect(vi.mocked(BoardVoteRepository.findByUser).mock.calls).toEqual([['u1', ['m1', 'm2']]]);
  });

  it('reads no votes for a guest', async () => {
    vi.mocked(BoardMessageRepository.search).mockResolvedValueOnce([found]);

    const results = await BoardMessageService.search('flexi', null);

    expect(results).toMatchObject([{ id: 'm1', myVote: 0 }]);
    expect(BoardVoteRepository.findByUser).not.toHaveBeenCalled();
  });
});
