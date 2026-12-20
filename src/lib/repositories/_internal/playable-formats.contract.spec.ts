/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import { rowsMatching } from '@/test-utils/contract-db/data-library';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { playableFormatFilter, playableFormatWhere } from './playable-formats';

// Contract: `playableFormatFilter` matches the same rows as
// `playableFormatWhere` on a real MongoDB — the MP3 format whose withdrawal
// date is absent or null, never a withdrawn one or another type. Runs only
// under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const WITHDRAWN = new Date('2026-01-01T00:00:00.000Z');
const releaseIds: string[] = [];

beforeAll(async () => {
  for (const deletedAt of [undefined, null, WITHDRAWN]) {
    const releaseId = await seed('release', {});
    releaseIds.push(releaseId);
    await seed('releaseDigitalFormat', { releaseId, formatType: 'MP3_320KBPS', deletedAt });
    await seed('releaseDigitalFormat', { releaseId, formatType: 'FLAC' });
  }
});

afterAll(async () => {
  await removeSeeded();
});

describe('playableFormatFilter (Docker Mongo contract)', () => {
  it('matches the same rows as the where: the active MP3 formats only', async () => {
    const byWhere = await rowsMatching.releaseDigitalFormat(
      { releaseId: releaseIds },
      playableFormatWhere
    );
    const byFilter = await dataModel('releaseDigitalFormat')
      .find({ releaseId: { $in: releaseIds }, ...playableFormatFilter }, { _id: 1 })
      .lean();

    expect({
      filter: byFilter.map(({ _id }) => String(_id)).sort(),
      count: byFilter.length,
    }).toEqual({ filter: byWhere.map(({ id }) => id).sort(), count: 2 });
  });
});
