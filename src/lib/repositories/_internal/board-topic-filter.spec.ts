/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NOTHING_ARCHIVED } from '@/test-utils/board-record-fixtures';
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { boardTopicFilter, boardTopicMatching } from './board-topic-filter';
import { containsText } from './filter-kit';

vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const CREATOR_ID = 'c'.repeat(24);

const users = fakeModel();

/** The clause that finds a topic by the username of a creator still on the board. */
const byCreator = { creatorId: { $in: [CREATOR_ID] }, creatorRemovedAt: null };

describe('boardTopicFilter', () => {
  it('listed is a topic not archived, whose creator is on the board or that others posted in', () => {
    expect(boardTopicFilter.listed).toEqual({
      archivedAt: null,
      $or: [{ creatorRemovedAt: null }, { replyCount: { $gt: 0 } }],
    });
  });
});

describe('boardTopicMatching', () => {
  beforeEach(() => {
    useFakeModels({ user: users });
    users.find.mockImplementation(() => fakeQuery([{ _id: CREATOR_ID }]));
  });

  // A creator removed from the board is not named on their topic, so their
  // username does not find it either.
  it('reads the term against the title and the creator’s username as text', async () => {
    await expect(boardTopicMatching('.*(', NOTHING_ARCHIVED)).resolves.toEqual({
      $or: [{ title: containsText('.*(') }, byCreator],
    });
    expect(users.find.mock.calls).toEqual([[{ username: containsText('.*(') }, { _id: 1 }]]);
  });

  it('also matches the tag the term names and the categories it is part of', async () => {
    await expect(boardTopicMatching('Viny', NOTHING_ARCHIVED)).resolves.toEqual({
      $or: [
        { title: containsText('Viny') },
        byCreator,
        { tags: 'viny' },
        { category: { $in: ['VINYL'] } },
      ],
    });
  });

  it('drops the @ or # a term starts with', async () => {
    await expect(boardTopicMatching('  #flexi ', NOTHING_ARCHIVED)).resolves.toEqual({
      $or: [{ title: containsText('flexi') }, byCreator, { tags: 'flexi' }],
    });
  });

  it('filters nothing for a term with no text, and looks for no creator', async () => {
    await expect(boardTopicMatching(' @ ', NOTHING_ARCHIVED)).resolves.toEqual({});
    expect(users.find).not.toHaveBeenCalled();
  });
});
