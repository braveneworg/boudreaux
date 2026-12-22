/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import { deleteRows, findRowIds, insertRow } from '@/test-utils/contract-db/contract-database';
import { STALE_JOB_MS } from '@/utils/async-job-lifecycle';

import { ArtistRepository } from '../artist-repository';
import { mayBeginRunFilter } from './async-job-filter';

// Contract: on a real MongoDB, `mayBeginRunFilter` matches exactly the jobs
// the runner gate lets begin — all but a fresh `processing` — for every way
// the status and start can be stored, and two runners racing to begin one
// job see exactly one winner. Runs only under `pnpm run test:db`.

const NOW = new Date('2026-10-03T12:00:00.000Z');
const FRESH = new Date(NOW.getTime() - 60_000);
const STALE = new Date(NOW.getTime() - STALE_JOB_MS - 60_000);

type StatusStorage = 'absent' | 'null' | 'pending' | 'processing' | 'succeeded' | 'failed';
type StartStorage = 'absent' | 'null' | 'fresh' | 'stale';

const STATUSES: StatusStorage[] = [
  'absent',
  'null',
  'pending',
  'processing',
  'succeeded',
  'failed',
];
const STARTS: StartStorage[] = ['absent', 'null', 'fresh', 'stale'];

const statusFor = (storage: StatusStorage): string | null | undefined =>
  storage === 'absent' ? undefined : storage === 'null' ? null : storage;
const startFor = (storage: StartStorage): Date | null | undefined =>
  storage === 'fresh' ? FRESH : storage === 'stale' ? STALE : storage === 'null' ? null : undefined;

const prefix = `__contract:${randomUUID()}:`;
const slugOf = (status: StatusStorage, start: StartStorage): string =>
  `${prefix}status=${status}:start=${start}`;

const findSlugs = async (filter: object): Promise<string[]> => {
  const ids = await findRowIds('artist', { slug: { startsWith: `${prefix}status=` } });
  const rows = await dataModel('artist')
    .find({ _id: { $in: ids }, ...filter }, { slug: 1 })
    .lean();
  return rows.map(({ slug }) => slug).sort();
};

/** What the pure gate says: only a fresh `processing` job is skipped. */
const mayBegin = (status: StatusStorage, start: StartStorage): boolean =>
  !(status === 'processing' && start === 'fresh');

const expectSlugs = (
  predicate: (status: StatusStorage, start: StartStorage) => boolean
): string[] =>
  STATUSES.flatMap((status) =>
    STARTS.filter((start) => predicate(status, start)).map((start) => slugOf(status, start))
  ).sort();

let raceId = '';

beforeAll(async () => {
  for (const status of STATUSES) {
    for (const start of STARTS) {
      await insertRow('artist', {
        firstName: prefix,
        surname: 'contract',
        slug: slugOf(status, start),
        bioStatus: statusFor(status),
        bioStartedAt: startFor(start),
      });
    }
  }
  raceId = await insertRow('artist', {
    firstName: prefix,
    surname: 'race',
    slug: `${prefix}race`,
    bioStatus: 'pending',
  });
});

afterAll(async () => {
  await deleteRows('artist', { slug: { startsWith: prefix } });
});

describe('mayBeginRunFilter (Docker Mongo contract)', () => {
  it('seeds one row per status × start storage', async () => {
    expect(await findSlugs({})).toEqual(expectSlugs(() => true));
  });

  it('matches every job the runner gate would not skip, for every storage', async () => {
    expect(await findSlugs(mayBeginRunFilter('bioStatus', 'bioStartedAt', NOW))).toEqual(
      expectSlugs(mayBegin)
    );
  });

  it('lets exactly one of two racing runners begin the same job', async () => {
    const began = await Promise.all([
      ArtistRepository.beginBioRun(raceId, new Date()),
      ArtistRepository.beginBioRun(raceId, new Date()),
    ]);

    expect(began.sort()).toEqual([false, true]);
  });
});
