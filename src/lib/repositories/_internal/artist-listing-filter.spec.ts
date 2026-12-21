/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  credits,
  formats,
  oid,
  releases,
  tracks,
  usePublicArtistFakes,
  videoCredits,
  videos,
} from '@/test-utils/artist-public-rows';
import { fakeQuery } from '@/test-utils/fake-data-model';

import { nameFieldFilters } from './artist-admin-reads';
import {
  homeSearchFilter,
  listedArtistFilter,
  releaseCreditedFilter,
} from './artist-listing-filter';
import { containsText } from './filter-kit';
import { playableFormatFilter } from './playable-formats';
import { publicVideoFilter } from './video-filter';
import { listedRelease, publicArtist } from './visibility';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const NOW = new Date('2026-06-01T00:00:00.000Z');

/**
 * Each related read answers ids named after what it was asked: a release or
 * video read by title answers `title:<word>`, any other `listed` or `live`;
 * a credit read answers `by:<each id asked about>`.
 */
const answerByQuestion = (): void => {
  const titleOr = (fallback: string) => (_: string, filter: { title?: { $regex: string } }) =>
    fakeQuery([filter.title ? `title:${filter.title.$regex}` : fallback]);
  releases.distinct.mockImplementation(titleOr('listed'));
  videos.distinct.mockImplementation(titleOr('live'));
  const creditedBy = (_: string, filter: Record<string, { $in: unknown[] }>) =>
    fakeQuery(Object.values(filter)[0]?.$in.map((id) => `by:${String(id)}`));
  credits.distinct.mockImplementation(creditedBy);
  videoCredits.distinct.mockImplementation(creditedBy);
};

/** The clauses a word may match, with release and video titles read as `answerByQuestion` says. */
const wordClauses = (word: string, withVideos: boolean): object[] => [
  ...nameFieldFilters(word),
  { akaNames: containsText(word) },
  { genres: containsText(word) },
  { _id: { $in: [`by:title:${word}`] } },
  ...(withVideos ? [{ _id: { $in: [`by:title:${word}`] } }] : []),
];

describe('artist listing filters', () => {
  beforeEach(() => {
    usePublicArtistFakes();
    answerByQuestion();
  });

  it('lists a public artist credited on a listed release or a live video on the index', async () => {
    expect({
      filter: await listedArtistFilter(undefined, NOW),
      releases: releases.distinct.mock.calls,
      videos: videos.distinct.mock.calls,
    }).toEqual({
      filter: { ...publicArtist.filter, _id: { $in: ['by:listed', 'by:live'] } },
      releases: [['_id', listedRelease.filter]],
      videos: [['_id', publicVideoFilter(NOW)]],
    });
  });

  it.each([undefined, '', ' ', '!?'])('adds no word clause for the search %j', async (search) => {
    expect(await listedArtistFilter(search, NOW)).not.toHaveProperty('$and');
  });

  // Different words may match different fields: "john smith" finds firstName + surname.
  it('needs every word to match a field, a listed release title or a live video title', async () => {
    const filter = await listedArtistFilter('john smith', NOW);

    expect([filter, releases.distinct.mock.calls.slice(1, 2)]).toEqual([
      expect.objectContaining({
        $and: [{ $or: wordClauses('john', true) }, { $or: wordClauses('smith', true) }],
      }),
      [['_id', { title: containsText('john'), ...listedRelease.filter }]],
    ]);
  });

  it('reads a word against live video titles only', async () => {
    await listedArtistFilter('john', NOW);

    expect(videos.distinct.mock.calls[1]).toEqual([
      '_id',
      { ...publicVideoFilter(NOW), title: containsText('john') },
    ]);
  });

  // A band credit alone never qualifies (ADR-0007), and an artist with only
  // videos has no tracks to offer the playlist search.
  it('keeps the playlist search to direct credits on listed releases', async () => {
    expect([await releaseCreditedFilter('john'), videos.distinct.mock.calls]).toEqual([
      {
        ...publicArtist.filter,
        _id: { $in: ['by:listed'] },
        $and: [{ $or: wordClauses('john', false) }],
      },
      [],
    ]);
  });

  it('finds a home search match by a credit on a listed release whose playable format holds a track', async () => {
    const [withTrack, withoutTrack] = [oid(1), oid(2)];
    formats.find.mockReturnValueOnce(
      fakeQuery([
        { _id: withTrack, releaseId: 'playable' },
        { _id: withoutTrack, releaseId: 'silent' },
      ])
    );
    tracks.distinct.mockReturnValueOnce(fakeQuery([withTrack]));

    expect({
      filter: await homeSearchFilter(undefined, NOW),
      formats: formats.find.mock.calls[0]?.[0],
      tracks: tracks.distinct.mock.calls[0],
    }).toEqual({
      filter: { ...publicArtist.filter, _id: { $in: ['by:playable', 'by:live'] } },
      formats: { releaseId: { $in: ['listed'] }, ...playableFormatFilter },
      tracks: ['formatId', { formatId: { $in: [withTrack, withoutTrack] } }],
    });
  });

  it('lets each home search word match a live video title too', async () => {
    formats.find.mockReturnValueOnce(fakeQuery([]));
    tracks.distinct.mockReturnValueOnce(fakeQuery([]));

    const filter = await homeSearchFilter('john smith', NOW);

    expect(filter).toEqual(
      expect.objectContaining({
        $and: [{ $or: wordClauses('john', true) }, { $or: wordClauses('smith', true) }],
      })
    );
  });
});
