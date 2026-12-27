/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import { boardTopicRecord as topic } from '@/test-utils/board-record-fixtures';

import { BoardTopicService } from './board-topic-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-topic-repository', () => ({
  BoardTopicRepository: { findPicked: vi.fn() },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: { countPublicByTopicSince: vi.fn() },
}));
vi.mock('@/lib/repositories/board-vote-repository', () => ({ BoardVoteRepository: {} }));
vi.mock('@/lib/repositories/board-member-repository', () => ({ BoardMemberRepository: {} }));

describe('BoardTopicService.list with a tag or a category picked', () => {
  it('reads the topics with a tag in the order the tag gives, whatever the sort', async () => {
    const pick = { kind: 'tag', value: 'flexi' } as const;
    vi.mocked(BoardTopicRepository.findPicked).mockResolvedValueOnce([
      topic('a'),
      topic('b'),
      topic('c'),
    ]);

    const page = await BoardTopicService.list({
      sort: 'trending',
      skip: 4,
      take: 2,
      search: 'x',
      pick,
    });

    expect([page.rows.map(({ id }) => id), page.nextSkip]).toEqual([['a', 'b'], 6]);
    expect(vi.mocked(BoardTopicRepository.findPicked).mock.calls).toEqual([
      [{ pick, skip: 4, take: 3, search: 'x' }],
    ]);
    expect(BoardMessageRepository.countPublicByTopicSince).not.toHaveBeenCalled();
  });
});
