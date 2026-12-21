/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';
import { rowsMatching, type FragmentWhere } from '@/test-utils/contract-db/data-library';
import type { RowMatch } from '@/test-utils/contract-db/documents';

import { digitalFormatFilter, digitalFormatWhere } from './digital-format-where';

// Contract: `digitalFormatWhere` matches exactly the rows the rule says on a
// real MongoDB, for every way `deletedAt` can be stored. Runs only under
// `pnpm run test:db`.

type Storage = 'absent' | 'null' | 'set';

const STORAGES: Storage[] = ['absent', 'null', 'set'];
const SET_AT = new Date('2026-01-01T00:00:00.000Z');

const dateFor = (storage: Storage): Date | null | undefined =>
  storage === 'set' ? SET_AT : storage === 'null' ? null : undefined;

const prefix = `__contract:${randomUUID()}:`;
let releaseId = '';

const scope = (): RowMatch<'releaseDigitalFormat'> => ({ releaseId });

const expectTypes = (predicate: (storage: Storage) => boolean): string[] =>
  STORAGES.filter(predicate)
    .map((storage) => `deletedAt=${storage}`)
    .sort();

const findTypes = async (where: FragmentWhere<'releaseDigitalFormat'>): Promise<string[]> => {
  const rows = await rowsMatching.releaseDigitalFormat(scope(), where);
  return rows.map(({ formatType }) => formatType).sort();
};

beforeAll(async () => {
  releaseId = await insertRow('release', {
    title: `${prefix}release`,
    releasedOn: SET_AT,
    coverArt: 'https://cdn.example.com/contract.webp',
  });

  // One row per storage, keyed by `formatType` (unique per release). A field
  // given as `undefined` is absent from the document.
  for (const storage of STORAGES) {
    await insertRow('releaseDigitalFormat', {
      releaseId,
      formatType: `deletedAt=${storage}`,
      deletedAt: dateFor(storage),
    });
  }
});

afterAll(async () => {
  await deleteRows('releaseDigitalFormat', scope());
  await deleteRows('release', { title: { startsWith: prefix } });
});

describe('digitalFormatWhere (Docker Mongo contract)', () => {
  it('seeds one row per storage', async () => {
    expect(await findTypes({})).toEqual(expectTypes(() => true));
  });

  it('active matches absent and null deletedAt — the bare `{ deletedAt: null }` missed absent', async () => {
    expect(await findTypes(digitalFormatWhere.active)).toEqual(
      expectTypes((storage) => storage !== 'set')
    );
  });

  it('a bare null filter misses the absent row (the defect this fragment replaces)', async () => {
    expect(await findTypes({ deletedAt: null })).toEqual(['deletedAt=null']);
  });

  it('withdrawn matches only a set deletedAt', async () => {
    expect(await findTypes(digitalFormatWhere.withdrawn)).toEqual(
      expectTypes((storage) => storage === 'set')
    );
  });

  it('the active Mongo filter matches the same rows as the active where', async () => {
    const byFilter = await dataModel('releaseDigitalFormat')
      .find({ releaseId, ...digitalFormatFilter.active }, { formatType: 1 })
      .lean();

    expect(byFilter.map(({ formatType }) => formatType).sort()).toEqual(
      await findTypes(digitalFormatWhere.active)
    );
  });

  describe('hasFiles', () => {
    // Its own release (tests run shuffled, so the storage rows above must
    // stay untouched): a legacy fileName stored each way with no track files,
    // and one row with no fileName but one track file.
    let fileReleaseId = '';

    beforeAll(async () => {
      fileReleaseId = await insertRow('release', {
        title: `${prefix}files`,
        releasedOn: SET_AT,
        coverArt: 'https://cdn.example.com/contract.webp',
      });
      await insertRow('releaseDigitalFormat', {
        releaseId: fileReleaseId,
        formatType: 'fileName=absent',
      });
      await insertRow('releaseDigitalFormat', {
        releaseId: fileReleaseId,
        formatType: 'fileName=null',
        fileName: null,
      });
      await insertRow('releaseDigitalFormat', {
        releaseId: fileReleaseId,
        formatType: 'fileName=set',
        fileName: 'album.zip',
      });
      const formatId = await insertRow('releaseDigitalFormat', {
        releaseId: fileReleaseId,
        formatType: 'files=one',
      });
      await insertRow('releaseDigitalFormatFile', {
        formatId,
        trackNumber: 1,
        s3Key: `${prefix}track.mp3`,
        fileName: '01.mp3',
        fileSize: BigInt(1),
        mimeType: 'audio/mpeg',
      });
    });

    afterAll(async () => {
      await deleteRows('releaseDigitalFormatFile', { s3Key: { startsWith: prefix } });
      await deleteRows('releaseDigitalFormat', { releaseId: fileReleaseId });
    });

    it('matches a legacy fileName or a track file, never an absent or null fileName alone', async () => {
      const rows = await rowsMatching.releaseDigitalFormat(
        { releaseId: fileReleaseId },
        digitalFormatWhere.hasFiles
      );
      expect(rows.map(({ formatType }) => formatType).sort()).toEqual([
        'fileName=set',
        'files=one',
      ]);
    });
  });
});
