/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardArchiveSearchRepository } from '@/lib/repositories/board-archive-search-repository';
import type { ArchivedMessageRecord, ArchivedTopicRecord } from '@/lib/types/domain/board-archive';
import { gravatarHash } from '@/lib/utils/gravatar-hash';
import { BOARD_MEMBER_VIEWER, boardRefusalOf } from '@/test-utils/board-record-fixtures';

import { BoardArchiveReads } from './board-archive-reads';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-archive-search-repository', () => ({
  BoardArchiveSearchRepository: { findPage: vi.fn(), findPicks: vi.fn() },
}));

const repository = vi.mocked(BoardArchiveSearchRepository);
const member = BOARD_MEMBER_VIEWER;
const moderator = { ...member, id: 'mod', isModerator: true };
const FORBIDDEN = { name: 'BoardForbiddenError', code: undefined, message: 'Unauthorized' };
const WHEN = new Date('2026-12-20T10:00:00.000Z');
const author = { id: 'u1', username: 'ann', email: 'ann@example.com' };
const annView = { id: 'u1', username: 'ann', avatarHash: gravatarHash('ann@example.com') };

const topic: ArchivedTopicRecord = {
  kind: 'topic',
  id: 't1',
  title: 'Flexi discs',
  author,
  archivedAt: WHEN,
  archivedBy: 'mo',
};
const message: ArchivedMessageRecord = {
  kind: 'message',
  id: 'm1',
  topicTitle: 'Lathe cuts',
  bodyText: 'hi',
  isReply: true,
  archivedWithin: null,
  author,
  archivedAt: WHEN,
  archivedBy: null,
};
const query = { search: 'ann', skip: 20, take: 2 };

describe('BoardArchiveReads.page', () => {
  it('sends each row without an email, its date as text', async () => {
    repository.findPage.mockResolvedValueOnce([topic, message]);

    await expect(BoardArchiveReads.page(moderator, query)).resolves.toEqual({
      rows: [
        { ...topic, author: annView, archivedAt: WHEN.toISOString() },
        { ...message, author: annView, archivedAt: WHEN.toISOString() },
      ],
      nextSkip: null,
    });
  });

  it('reads one row more than it sends, to say whether another page follows', async () => {
    repository.findPage.mockResolvedValueOnce([topic, message, { ...message, id: 'm2' }]);

    const { rows, nextSkip } = await BoardArchiveReads.page(moderator, query);

    expect([repository.findPage.mock.calls, rows.map(({ id }) => id), nextSkip]).toEqual([
      [[{ ...query, take: 3 }]],
      ['t1', 'm1'],
      22,
    ]);
  });

  it('refuses anyone who is not a moderator', async () => {
    await expect(boardRefusalOf(BoardArchiveReads.page(member, query))).resolves.toEqual(FORBIDDEN);
    expect(repository.findPage).not.toHaveBeenCalled();
  });
});

describe('BoardArchiveReads.picks', () => {
  it('sends the archived tags and categories, the date as text', async () => {
    const pick = { kind: 'tag', value: 'flexi' } as const;
    repository.findPicks.mockResolvedValueOnce([{ pick, archivedAt: WHEN, archivedBy: 'mo' }]);

    await expect(BoardArchiveReads.picks(moderator)).resolves.toEqual([
      { pick, archivedAt: WHEN.toISOString(), archivedBy: 'mo' },
    ]);
  });

  it('refuses anyone who is not a moderator', async () => {
    await expect(boardRefusalOf(BoardArchiveReads.picks(member))).resolves.toEqual(FORBIDDEN);
    expect(repository.findPicks).not.toHaveBeenCalled();
  });
});
