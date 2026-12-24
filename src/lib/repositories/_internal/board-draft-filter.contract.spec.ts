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
// rows the rule says on a real MongoDB, for every way `messageId` and
// `discardedAt` can be stored: absent, null, and set. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const AT = new Date('2026-12-24T12:00:00.000Z');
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
  const absent = { messageId: undefined, discardedAt: undefined };
  const rows: Array<SeedRow<'boardAttachment'>> = [
    { ...base, ...absent, authorId: ann, fileName: 'ann-absent', uploadKey: `${prefix}a` },
    {
      ...base,
      authorId: ann,
      fileName: 'ann-null',
      uploadKey: `${prefix}b`,
      messageId: null,
      discardedAt: null,
    },
    {
      ...base,
      ...absent,
      authorId: ann,
      fileName: 'ann-posted',
      uploadKey: `${prefix}c`,
      messageId,
    },
    { ...base, ...absent, authorId: bob, fileName: 'bob-absent', uploadKey: `${prefix}d` },
    {
      ...base,
      ...absent,
      authorId: bob,
      fileName: 'bob-posted',
      uploadKey: `${prefix}e`,
      messageId,
    },
    {
      ...base,
      ...absent,
      authorId: ann,
      fileName: 'ann-discarded',
      uploadKey: `${prefix}f`,
      discardedAt: AT,
    },
    {
      ...base,
      authorId: ann,
      fileName: 'ann-discarded-null',
      uploadKey: `${prefix}g`,
      messageId: null,
      discardedAt: AT,
    },
    // No write stores this one: a message claims only a draft, and only a
    // draft is marked. The fragment still has an answer for it.
    {
      ...base,
      authorId: ann,
      fileName: 'ann-posted-discarded',
      uploadKey: `${prefix}h`,
      messageId,
      discardedAt: AT,
    },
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

  it.each(['ann-absent', 'ann-null'])('withId finds the draft %s', async (name) => {
    await expect(namesMatching(boardDraftFilter.withId(idOf(name)))).resolves.toEqual([name]);
  });

  it('withId finds nothing for an attachment a message carries', async () => {
    await expect(namesMatching(boardDraftFilter.withId(idOf('ann-posted')))).resolves.toEqual([]);
  });

  it.each(['ann-discarded', 'ann-discarded-null'])(
    'withId finds nothing for %s: a row marked discarded is no draft',
    async (name) => {
      await expect(namesMatching(boardDraftFilter.withId(idOf(name)))).resolves.toEqual([]);
    }
  );

  it.each(['ann-discarded', 'ann-discarded-null'])(
    'discardedWithId finds %s, which no message carries',
    async (name) => {
      await expect(namesMatching(boardDraftFilter.discardedWithId(idOf(name)))).resolves.toEqual([
        name,
      ]);
    }
  );

  it.each(['ann-absent', 'ann-null', 'ann-posted', 'ann-posted-discarded'])(
    'discardedWithId finds nothing for %s',
    async (name) => {
      await expect(namesMatching(boardDraftFilter.discardedWithId(idOf(name)))).resolves.toEqual(
        []
      );
    }
  );
});
