/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';
import type { SeedRow } from '@/test-utils/contract-db/documents';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { boardDraftFilter } from './board-draft-filter';

// Contract: the one definition of a draft attachment matches exactly the
// rows the rule says on a real MongoDB, for every way `messageId` can be
// stored: absent, null, and set. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

/** The seeded attachments' ids, by the name each is seeded under. */
const ids = new Map<string, string>();
const idOf = (name: string): string => ids.get(name) ?? '';
let annId = '';

/** The names of the seeded attachments a filter matches, in name order. */
const namesMatching = async (filter: object): Promise<string[]> => {
  const rows = await dataModel('boardAttachment')
    .find({ $and: [{ _id: { $in: [...ids.values()] } }, filter] }, { fileName: 1 })
    .lean();

  return rows.map(({ fileName }) => fileName).toSorted();
};

beforeAll(async () => {
  const ann = await seed('user');
  const bob = await seed('user');
  const messageId = await seed('boardMessage', { authorId: ann, parentId: null, decidedBy: null });
  const base = { kind: 'AUDIO', uploadBytes: 2048, uploadType: 'audio/mpeg' } as const;
  const rows: Array<SeedRow<'boardAttachment'>> = [
    { ...base, authorId: ann, fileName: 'ann-absent', uploadKey: 'a', messageId: undefined },
    { ...base, authorId: ann, fileName: 'ann-null', uploadKey: 'b', messageId: null },
    { ...base, authorId: ann, fileName: 'ann-posted', uploadKey: 'c', messageId },
    { ...base, authorId: bob, fileName: 'bob-absent', uploadKey: 'd', messageId: undefined },
    { ...base, authorId: bob, fileName: 'bob-posted', uploadKey: 'e', messageId },
  ];
  for (const row of rows) {
    ids.set(row.fileName, await insertRow('boardAttachment', row));
  }
  annId = ann;
});

afterAll(async () => {
  await deleteRows('boardAttachment', { id: [...ids.values()] });
  await removeSeeded();
});

describe('boardDraftFilter (Docker Mongo contract)', () => {
  it('heldBy finds what an author uploaded and no message carries, stored null or absent', async () => {
    await expect(namesMatching(boardDraftFilter.heldBy(annId))).resolves.toEqual([
      'ann-absent',
      'ann-null',
    ]);
  });

  it.each(['ann-absent', 'ann-null', 'bob-absent'])('withId finds the draft %s', async (name) => {
    await expect(namesMatching(boardDraftFilter.withId(idOf(name)))).resolves.toEqual([name]);
  });

  it.each(['ann-posted', 'bob-posted'])(
    'withId finds nothing for %s, which a message carries',
    async (name) => {
      await expect(namesMatching(boardDraftFilter.withId(idOf(name)))).resolves.toEqual([]);
    }
  );
});
