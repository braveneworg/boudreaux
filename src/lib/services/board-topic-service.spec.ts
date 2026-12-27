/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import { BoardVoteRepository } from '@/lib/repositories/board-vote-repository';
import {
  BOARD_ANN,
  BOARD_BOB,
  BOARD_FIXTURE_NOW,
  boardTopicRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardTopicService } from './board-topic-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-topic-repository', () => ({
  BoardTopicRepository: {
    findListedById: vi.fn(),
    findRun: vi.fn(),
    findListedByIds: vi.fn(),
    findDescription: vi.fn(async () => null),
  },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: { countPublicByTopicSince: vi.fn(), findParticipantIds: vi.fn() },
}));
vi.mock('@/lib/repositories/board-vote-repository', () => ({
  BoardVoteRepository: { countByTopicSince: vi.fn() },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: {
    findAuthorsByIds: vi.fn(),
    findAuthorsByUsernames: vi.fn(async () => []),
  },
}));

const NOW = BOARD_FIXTURE_NOW;
const WEEK_AGO = new Date('2026-12-10T12:00:00.000Z');
const ann = BOARD_ANN;
const bob = BOARD_BOB;
const topic = boardTopicRecord;

const idsOf = ({ rows }: { rows: Array<{ id: string }> }): string[] => rows.map(({ id }) => id);

describe('BoardTopicService.list', () => {
  it('reads one more than a page of the newest topics, to know whether more follow', async () => {
    vi.mocked(BoardTopicRepository.findRun).mockResolvedValueOnce([
      topic('a'),
      topic('b'),
      topic('c'),
    ]);

    const page = await BoardTopicService.list({ sort: 'recent', skip: 4, take: 2 }, NOW);

    expect([idsOf(page), page.nextSkip]).toEqual([['a', 'b'], 6]);
    expect(vi.mocked(BoardTopicRepository.findRun).mock.calls).toEqual([
      [{ newestFirst: true, skip: 4, take: 3, search: undefined }],
    ]);
  });

  it('ends the list on a short page', async () => {
    vi.mocked(BoardTopicRepository.findRun).mockResolvedValueOnce([topic('a')]);

    const page = await BoardTopicService.list(
      { sort: 'oldest', skip: 0, take: 2, search: 'x' },
      NOW
    );

    expect([idsOf(page), page.nextSkip]).toEqual([['a'], null]);
    expect(vi.mocked(BoardTopicRepository.findRun).mock.calls).toEqual([
      [{ newestFirst: false, skip: 0, take: 3, search: 'x' }],
    ]);
  });

  describe('trending', () => {
    const active = (): void => {
      vi.mocked(BoardMessageRepository.countPublicByTopicSince).mockResolvedValueOnce([
        { topicId: 'a', count: 1 },
        { topicId: 'b', count: 5 },
      ]);
      vi.mocked(BoardVoteRepository.countByTopicSince).mockResolvedValueOnce([
        { topicId: 'a', count: 1 },
      ]);
    };

    it('puts the most active topics of the last seven days first, then the newest', async () => {
      active();
      vi.mocked(BoardTopicRepository.findListedByIds).mockResolvedValueOnce([
        topic('a'),
        topic('b'),
      ]);
      vi.mocked(BoardTopicRepository.findRun).mockResolvedValueOnce([topic('c'), topic('d')]);

      const page = await BoardTopicService.list({ sort: 'trending', skip: 0, take: 3 }, NOW);

      expect([idsOf(page), page.nextSkip]).toEqual([['b', 'a', 'c'], 3]);
      expect(vi.mocked(BoardMessageRepository.countPublicByTopicSince).mock.calls).toEqual([
        [WEEK_AGO],
      ]);
      expect(vi.mocked(BoardVoteRepository.countByTopicSince).mock.calls).toEqual([[WEEK_AGO]]);
      expect(vi.mocked(BoardTopicRepository.findListedByIds).mock.calls).toEqual([
        [['b', 'a'], undefined],
      ]);
      expect(vi.mocked(BoardTopicRepository.findRun).mock.calls).toEqual([
        [{ newestFirst: true, skip: 0, take: 2, search: undefined, excludeIds: ['b', 'a'] }],
      ]);
    });

    it('continues into the rest on a later page', async () => {
      active();
      vi.mocked(BoardTopicRepository.findListedByIds).mockResolvedValueOnce([
        topic('a'),
        topic('b'),
      ]);
      vi.mocked(BoardTopicRepository.findRun).mockResolvedValueOnce([topic('e')]);

      const page = await BoardTopicService.list({ sort: 'trending', skip: 5, take: 3 }, NOW);

      expect([idsOf(page), page.nextSkip]).toEqual([['e'], null]);
      expect(vi.mocked(BoardTopicRepository.findRun).mock.calls[0]?.[0]).toMatchObject({
        skip: 3,
        take: 4,
      });
    });

    it('reads no further when the active topics fill the page and more', async () => {
      active();
      vi.mocked(BoardTopicRepository.findListedByIds).mockResolvedValueOnce([
        topic('a'),
        topic('b'),
      ]);

      const page = await BoardTopicService.list({ sort: 'trending', skip: 0, take: 1 }, NOW);

      expect([idsOf(page), page.nextSkip]).toEqual([['b'], 1]);
      expect(BoardTopicRepository.findRun).not.toHaveBeenCalled();
    });
  });
});

describe('BoardTopicService.open', () => {
  it('answers null for a topic the list does not show', async () => {
    vi.mocked(BoardTopicRepository.findListedById).mockResolvedValueOnce(null);

    await expect(BoardTopicService.open('a', null)).resolves.toBeNull();
  });

  it('shows the header: what it is about, its tags, and who took part', async () => {
    vi.mocked(BoardTopicRepository.findListedById).mockResolvedValueOnce(topic('a'));
    vi.mocked(BoardMessageRepository.findParticipantIds).mockResolvedValueOnce([
      'u2',
      'u1',
      'u3',
      'u4',
      'u5',
      'u6',
    ]);
    vi.mocked(BoardMemberRepository.findAuthorsByIds).mockResolvedValueOnce([ann, bob]);

    const view = await BoardTopicService.open('a', null);

    expect(view).toMatchObject({
      id: 'a',
      description: 'About it.',
      tags: ['one'],
      participantCount: 6,
    });
    // In the order they first posted, whatever order the users were read in.
    expect(view?.participants.map(({ username }) => username)).toEqual(['bob', 'ann']);
    expect(vi.mocked(BoardMemberRepository.findAuthorsByIds).mock.calls).toEqual([
      [['u2', 'u1', 'u3', 'u4', 'u5']],
    ]);
  });

  it('shows nothing a removed creator wrote about it', async () => {
    vi.mocked(BoardTopicRepository.findListedById).mockResolvedValueOnce(
      topic('a', { creatorRemovedAt: NOW, replyCount: 2 })
    );
    vi.mocked(BoardMessageRepository.findParticipantIds).mockResolvedValueOnce([]);
    vi.mocked(BoardMemberRepository.findAuthorsByIds).mockResolvedValueOnce([]);

    await expect(BoardTopicService.open('a', null)).resolves.toMatchObject({
      creator: null,
      description: '',
    });
  });
});
