/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import {
  readArchivedPicks,
  storedCategoriesUnder,
  withoutArchivedPicks,
} from './board-archived-picks';

vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const picks = fakeModel();
const archived = { tags: ['old'], categories: ['ART'] } as const;

const stored = (kind: string, value: string): object => ({
  _id: 'a'.repeat(24),
  kind,
  value,
  archivedAt: new Date(0),
  archivedBy: 'b'.repeat(24),
});

beforeEach(() => useFakeModels({ boardArchivedPick: picks }));

describe('readArchivedPicks', () => {
  it('answers the tags and the categories apart', async () => {
    picks.find.mockReturnValueOnce(fakeQuery([stored('tag', 'old'), stored('category', 'ART')]));

    await expect(readArchivedPicks()).resolves.toEqual(archived);
  });

  it('leaves out a stored category the board does not have', async () => {
    picks.find.mockReturnValueOnce(fakeQuery([stored('category', 'POTTERY')]));

    await expect(readArchivedPicks()).resolves.toEqual({ tags: [], categories: [] });
  });
});

describe('withoutArchivedPicks', () => {
  it('takes an archived tag off a topic and keeps the order of the rest', () => {
    const topic = { id: 't1', tags: ['one', 'old', 'two'], category: 'GEAR' as const };

    expect(withoutArchivedPicks(topic, archived)).toEqual({ ...topic, tags: ['one', 'two'] });
  });

  it('shows a topic of an archived category under General', () => {
    expect(withoutArchivedPicks({ tags: [], category: 'ART' }, archived).category).toBe('GENERAL');
  });
});

describe('storedCategoriesUnder', () => {
  it.each([
    ['a category in use', ['GEAR'], ['GEAR']],
    ['an archived category', ['ART'], []],
    ['General', ['GENERAL'], ['GENERAL', 'ART']],
  ] as const)('answers what is stored under %s', (_name, shown, expected) => {
    expect(storedCategoriesUnder(shown, archived)).toEqual(expected);
  });
});
