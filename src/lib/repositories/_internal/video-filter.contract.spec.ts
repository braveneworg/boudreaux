/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import { deleteRows, findRowIds, insertRow } from '@/test-utils/contract-db/contract-database';
import type { RowMatch } from '@/test-utils/contract-db/documents';

import { liveVideoFilter, publicVideoFilter, videoFilter } from './video-filter';

// Contract: `videoFilter` and the two dated filters match exactly the rows the
// rule says on a real MongoDB, for every way `publishedAt` and `archivedAt`
// can be stored. Runs only under `pnpm run test:db`.

const NOW = new Date('2026-06-01T00:00:00.000Z');
const PAST = new Date('2026-01-01T00:00:00.000Z');
const FUTURE = new Date('2026-12-01T00:00:00.000Z');

type PublishedStorage = 'absent' | 'null' | 'past' | 'future';
type ArchivedStorage = 'absent' | 'null' | 'set';

const PUBLISHED: PublishedStorage[] = ['absent', 'null', 'past', 'future'];
const ARCHIVED: ArchivedStorage[] = ['absent', 'null', 'set'];

const publishedFor = (storage: PublishedStorage): Date | null | undefined =>
  storage === 'past' ? PAST : storage === 'future' ? FUTURE : storage === 'null' ? null : undefined;
const archivedFor = (storage: ArchivedStorage): Date | null | undefined =>
  storage === 'set' ? PAST : storage === 'null' ? null : undefined;

const prefix = `__contract:${randomUUID()}:`;
const titleOf = (published: PublishedStorage, archived: ArchivedStorage): string =>
  `${prefix}publishedAt=${published}:archivedAt=${archived}`;

const scope = (): RowMatch<'video'> => ({ title: { startsWith: prefix } });

const expectTitles = (
  predicate: (published: PublishedStorage, archived: ArchivedStorage) => boolean
): string[] =>
  PUBLISHED.flatMap((published) =>
    ARCHIVED.filter((archived) => predicate(published, archived)).map((archived) =>
      titleOf(published, archived)
    )
  ).sort();

const findTitles = async (filter: object): Promise<string[]> => {
  const ids = await findRowIds('video', scope());
  const rows = await dataModel('video')
    .find({ _id: { $in: ids }, ...filter }, { title: 1 })
    .lean();
  return rows.map(({ title }) => title).sort();
};

beforeAll(async () => {
  // One row per (publishedAt, archivedAt) storage pair; a field given as
  // `undefined` is absent from the document.
  for (const published of PUBLISHED) {
    for (const archived of ARCHIVED) {
      await insertRow('video', {
        title: titleOf(published, archived),
        artist: 'contract',
        category: 'MUSIC',
        s3Key: `contract/${randomUUID()}.mp4`,
        fileName: 'contract.mp4',
        mimeType: 'video/mp4',
        publishedAt: publishedFor(published),
        archivedAt: archivedFor(archived),
      });
    }
  }
});

afterAll(async () => {
  await deleteRows('video', scope());
});

describe('videoFilter (Docker Mongo contract)', () => {
  it('seeds one row per storage pair', async () => {
    expect(await findTitles({})).toEqual(expectTitles(() => true));
  });

  it('draft matches absent and null publishedAt', async () => {
    expect(await findTitles(videoFilter.draft)).toEqual(
      expectTitles((published) => published === 'absent' || published === 'null')
    );
  });

  it('published matches a past or future go-live moment: scheduled ∪ live', async () => {
    expect(await findTitles(videoFilter.published)).toEqual(
      expectTitles((published) => published === 'past' || published === 'future')
    );
  });

  it('live at now matches only a go-live moment that has arrived', async () => {
    expect(await findTitles(liveVideoFilter(NOW))).toEqual(
      expectTitles((published) => published === 'past')
    );
  });

  it('notArchived matches absent and null archivedAt; archived only a set one', async () => {
    expect(await findTitles(videoFilter.notArchived)).toEqual(
      expectTitles((_, archived) => archived !== 'set')
    );
    expect(await findTitles(videoFilter.archived)).toEqual(
      expectTitles((_, archived) => archived === 'set')
    );
  });

  it('public at now matches only a live row that is not archived', async () => {
    expect(await findTitles(publicVideoFilter(NOW))).toEqual(
      expectTitles((published, archived) => published === 'past' && archived !== 'set')
    );
  });
});
