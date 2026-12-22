/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { playableFormatFilter } from './playable-formats';

// Contract: `playableFormatFilter` matches, on a real MongoDB, the MP3 format
// whose withdrawal date is absent or null, never a withdrawn one or another
// type. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const WITHDRAWN = new Date('2026-01-01T00:00:00.000Z');
const releaseIds: string[] = [];
const activeMp3Ids: string[] = [];

beforeAll(async () => {
  for (const deletedAt of [undefined, null, WITHDRAWN]) {
    const releaseId = await seed('release', {});
    releaseIds.push(releaseId);
    const mp3Id = await seed('releaseDigitalFormat', {
      releaseId,
      formatType: 'MP3_320KBPS',
      deletedAt,
    });
    if (!deletedAt) activeMp3Ids.push(mp3Id);
    await seed('releaseDigitalFormat', { releaseId, formatType: 'FLAC' });
  }
});

afterAll(async () => {
  await removeSeeded();
});

describe('playableFormatFilter (Docker Mongo contract)', () => {
  it('matches the active MP3 formats only', async () => {
    const found = await dataModel('releaseDigitalFormat')
      .find({ releaseId: { $in: releaseIds }, ...playableFormatFilter }, { _id: 1 })
      .lean();

    expect(found.map(({ _id }) => String(_id)).sort()).toEqual([...activeMp3Ids].sort());
    expect(activeMp3Ids).toHaveLength(2);
  });
});
