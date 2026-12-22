/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { VideoListFilters } from '@/lib/types/domain/video';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { VideoRepository } from './video-repository';

// Contract: the video listings, searches and counts on a real MongoDB, each
// narrowed to this spec's own rows by a word only they hold. The artist
// filter is `video-artist-filter`'s and the state filters `video-filter`'s.
// Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const word = randomUUID();
const { seed, removeSeeded } = sampleSeeder(prefix);
const PAST = new Date('2026-01-01T00:00:00.000Z');
const FUTURE = new Date('2100-01-01T00:00:00.000Z');
const LIVE = { publishedAt: PAST };
const day = (n: number): Date => new Date(Date.UTC(2026, 0, n));
const ids: Record<string, string> = {};

const idsOf = (videos: Array<{ id: string }>): string[] => videos.map(({ id }) => id);
const listed = async (filters: VideoListFilters): Promise<string[]> =>
  idsOf(await VideoRepository.findMany({ search: word, take: 50, ...filters }));
const published = async (
  filters: Parameters<typeof VideoRepository.findPublished>[0]
): Promise<string[]> => idsOf(await VideoRepository.findPublished({ search: word, ...filters }));

beforeAll(async () => {
  ids.byTitle = await seed('video', {
    ...LIVE,
    title: `b ${word.toUpperCase()}`,
    releasedOn: day(5),
    durationSeconds: 215,
    posterUrl: 'https://cdn.example.com/p.jpg',
  });
  ids.byArtist = await seed('video', {
    ...LIVE,
    title: `a ${prefix}`,
    artist: `The ${word}`,
    releasedOn: day(4),
  });
  ids.undated = await seed('video', { ...LIVE, artist: word, title: 'd', releasedOn: undefined });
  ids.byDescription = await seed('video', {
    ...LIVE,
    description: `about ${word}`,
    releasedOn: day(3),
  });
  ids.draft = await seed('video', { artist: word, releasedOn: day(2) });
  ids.scheduled = await seed('video', { artist: word, publishedAt: FUTURE, releasedOn: day(1) });
  ids.archived = await seed('video', { ...LIVE, artist: word, archivedAt: PAST });
});

afterAll(removeSeeded);

describe('VideoRepository admin listing (Docker Mongo contract)', () => {
  it('searches title, artist and description, newest release first, undated last', async () => {
    expect(await listed({})).toEqual([
      ids.byTitle,
      ids.byArtist,
      ids.byDescription,
      ids.draft,
      ids.scheduled,
      ids.undated,
    ]);
  });

  it('sorts the other way, undated first', async () => {
    expect(await listed({ sort: 'asc' })).toEqual([
      ids.undated,
      ids.scheduled,
      ids.draft,
      ids.byDescription,
      ids.byArtist,
      ids.byTitle,
    ]);
  });

  it('narrows to published, draft or archived; a scheduled video is published', async () => {
    expect([
      await listed({ published: true }),
      await listed({ published: false }),
      await listed({ archived: true }),
    ]).toEqual([
      [ids.byTitle, ids.byArtist, ids.byDescription, ids.scheduled, ids.undated],
      [ids.draft],
      [ids.archived],
    ]);
  });

  it('pages by skip and take, five by default', async () => {
    expect([
      await listed({ skip: 1, take: 2 }),
      (await VideoRepository.findMany({ search: word })).length,
      await listed({ take: 0 }),
    ]).toEqual([[ids.byArtist, ids.byDescription], 5, []]);
  });
});

describe('VideoRepository public reads (Docker Mongo contract)', () => {
  it('lists the live videos found by title or artist, and counts the same ones', async () => {
    expect(await published({ take: 50 })).toEqual([ids.byTitle, ids.byArtist, ids.undated]);
    expect(await VideoRepository.countPublished({ search: word })).toBe(3);
    expect(await published({ sort: 'asc', skip: 1, take: 1 })).toEqual([ids.byArtist]);
  });

  it('searches summaries of the live videos by title order', async () => {
    const found = await VideoRepository.searchPublished(word, 2);

    expect(found).toEqual([
      {
        id: ids.byArtist,
        title: `a ${prefix}`,
        artist: `The ${word}`,
        durationSeconds: null,
        posterUrl: null,
        s3Key: expect.any(String),
      },
      {
        id: ids.byTitle,
        title: `b ${word.toUpperCase()}`,
        artist: expect.any(String),
        durationSeconds: 215,
        posterUrl: 'https://cdn.example.com/p.jpg',
        s3Key: expect.any(String),
      },
    ]);
  });

  it('answers none to a search for none', async () => {
    expect(await VideoRepository.searchPublished(word, 0)).toEqual([]);
  });

  it('resolves only the live videos of the ids asked for', async () => {
    const asked = [ids.scheduled, ids.byTitle, ids.archived, ids.draft, ids.byArtist];

    expect(idsOf(await VideoRepository.findManyByIds(asked)).sort()).toEqual(
      [ids.byTitle, ids.byArtist].sort()
    );
    expect(await VideoRepository.findManyByIds([])).toEqual([]);
  });

  // Other specs store videos at the same time, so only the floor is certain.
  it('counts every video, the live ones or the drafts', async () => {
    expect(await VideoRepository.count()).toBeGreaterThanOrEqual(7);
    expect(await VideoRepository.count({ published: true })).toBeGreaterThanOrEqual(4);
    expect(await VideoRepository.count({ published: false })).toBeGreaterThanOrEqual(1);
  });
});
