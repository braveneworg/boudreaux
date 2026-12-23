/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type * as BoardMessageFilter from '@/lib/repositories/_internal/board-message-filter';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import { BoardVoteRepository } from '@/lib/repositories/board-vote-repository';
import {
  BOARD_BOB,
  BOARD_MEMBER_VIEWER,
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

const bob = BOARD_BOB;
const viewer = BOARD_MEMBER_VIEWER;
const message = boardMessageRecord;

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
