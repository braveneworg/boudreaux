/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardArchiveRepository } from '@/lib/repositories/board-archive-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import {
  BOARD_FIXTURE_NOW,
  BOARD_MEMBER_VIEWER,
  boardFailureOf,
  boardTopicRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardTopicService } from './board-topic-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-archive-repository', () => ({
  BoardArchiveRepository: { findArchivedPicks: vi.fn(async () => ({ tags: [], categories: [] })) },
}));
vi.mock('@/lib/repositories/board-topic-repository', () => ({
  BoardTopicRepository: { create: vi.fn(), count: vi.fn(), countByCreatorSince: vi.fn() },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({ BoardMessageRepository: {} }));
vi.mock('@/lib/repositories/board-vote-repository', () => ({ BoardVoteRepository: {} }));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findAuthorsByUsernames: vi.fn(async () => []) },
}));

const NOW = BOARD_FIXTURE_NOW;
const DAY_AGO = new Date('2026-12-16T12:00:00.000Z');
const topic = boardTopicRecord;
const viewer = BOARD_MEMBER_VIEWER;
const failureOf = boardFailureOf;

describe('BoardTopicService.create', () => {
  const input = {
    title: '  Flexi   discs ',
    description: '',
    category: 'RECORDS' as const,
    tags: ['#Flexi', 'flexi', ' Lathe Cut ', ''],
    attachmentId: null,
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
          description: '',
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

  it('refuses a tag a moderator archived, however it was typed', async () => {
    vi.mocked(BoardTopicRepository.countByCreatorSince).mockResolvedValueOnce(0);
    vi.mocked(BoardArchiveRepository.findArchivedPicks).mockResolvedValueOnce({
      tags: ['lathe-cut'],
      categories: [],
    });

    await expect(failureOf(BoardTopicService.create(viewer, input, NOW))).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'The tag “lathe-cut” can’t be used any more. Take it out, then try again.',
      field: 'tags',
    });
    expect(BoardTopicRepository.create).not.toHaveBeenCalled();
  });

  it('refuses a category a moderator archived', async () => {
    vi.mocked(BoardTopicRepository.countByCreatorSince).mockResolvedValueOnce(0);
    vi.mocked(BoardArchiveRepository.findArchivedPicks).mockResolvedValueOnce({
      tags: [],
      categories: ['RECORDS'],
    });

    await expect(failureOf(BoardTopicService.create(viewer, input, NOW))).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'The category Records can’t be used any more. Choose another.',
      field: 'category',
    });
    expect(BoardTopicRepository.create).not.toHaveBeenCalled();
  });
});
