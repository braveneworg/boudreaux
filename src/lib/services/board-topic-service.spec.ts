/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import { BoardVoteRepository } from '@/lib/repositories/board-vote-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import type { BoardTopicWithCreatorRecord } from '@/lib/types/domain/board-records';

import { BoardTopicService } from './board-topic-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-topic-repository', () => ({
  BoardTopicRepository: {
    create: vi.fn(),
    count: vi.fn(),
    countByCreatorSince: vi.fn(),
    findListedById: vi.fn(),
    findRun: vi.fn(),
    findListedByIds: vi.fn(),
  },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: { countPublicByTopicSince: vi.fn(), findParticipantIds: vi.fn() },
}));
vi.mock('@/lib/repositories/board-vote-repository', () => ({
  BoardVoteRepository: { countByTopicSince: vi.fn() },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findAuthorsByIds: vi.fn() },
}));

const NOW = new Date('2026-12-17T12:00:00.000Z');
const WEEK_AGO = new Date('2026-12-10T12:00:00.000Z');
const DAY_AGO = new Date('2026-12-16T12:00:00.000Z');
const ann = { id: 'u1', username: 'ann', email: 'ann@example.com' };
const bob = { id: 'u2', username: 'bob', email: 'bob@example.com' };

const topic = (id: string, over: Partial<BoardTopicWithCreatorRecord> = {}) => ({
  id,
  creatorId: 'u1',
  title: `Topic ${id}`,
  description: 'About it.',
  category: 'GENERAL' as const,
  tags: ['one'],
  accent: 'yellow',
  replyCount: 0,
  creatorRemovedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  creator: ann,
  ...over,
});

const viewer: BoardViewer = {
  id: 'u1',
  username: 'ann',
  isAdmin: false,
  isModerator: false,
  isRemoved: false,
};

const failureOf = async (promise: Promise<unknown>): Promise<{ code?: string; message?: string }> =>
  promise.then(
    () => ({}),
    ({ code, message }: { code?: string; message?: string }) => ({ code, message })
  );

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

    await expect(BoardTopicService.open('a')).resolves.toBeNull();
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

    const view = await BoardTopicService.open('a');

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

    await expect(BoardTopicService.open('a')).resolves.toMatchObject({
      creator: null,
      description: '',
    });
  });
});

describe('BoardTopicService.create', () => {
  const input = {
    title: '  Flexi   discs ',
    description: ' Who still presses them? ',
    category: 'RECORDS' as const,
    tags: ['#Flexi', 'flexi', ' Lathe Cut ', ''],
  };

  it('stores a tidied topic wearing the next accent', async () => {
    vi.mocked(BoardTopicRepository.countByCreatorSince).mockResolvedValueOnce(0);
    vi.mocked(BoardTopicRepository.count).mockResolvedValueOnce(9);
    vi.mocked(BoardTopicRepository.create).mockResolvedValueOnce(topic('new'));

    await expect(BoardTopicService.create(viewer, input, NOW)).resolves.toMatchObject({
      id: 'new',
    });
    expect(vi.mocked(BoardTopicRepository.create).mock.calls).toEqual([
      [
        {
          creatorId: 'u1',
          title: 'Flexi discs',
          description: 'Who still presses them?',
          category: 'RECORDS',
          tags: ['flexi', 'lathe-cut'],
          accent: 'pink',
        },
      ],
    ]);
    expect(vi.mocked(BoardTopicRepository.countByCreatorSince).mock.calls).toEqual([
      ['u1', DAY_AGO],
    ]);
  });

  it('refuses a sixth topic in a day', async () => {
    vi.mocked(BoardTopicRepository.countByCreatorSince).mockResolvedValueOnce(5);

    await expect(failureOf(BoardTopicService.create(viewer, input, NOW))).resolves.toEqual({
      code: 'LIMIT_EXCEEDED',
      message: 'You can start 5 topics a day. Try again tomorrow.',
    });
    expect(BoardTopicRepository.create).not.toHaveBeenCalled();
  });

  it('refuses a member who was removed from the board', async () => {
    await expect(
      failureOf(BoardTopicService.create({ ...viewer, isRemoved: true }, input, NOW))
    ).resolves.toMatchObject({ code: 'INVALID_INPUT' });
    expect(BoardTopicRepository.countByCreatorSince).not.toHaveBeenCalled();
  });
});
