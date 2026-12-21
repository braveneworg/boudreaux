/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import type { CreateFeaturedArtistData, FeaturedArtist } from '@/lib/types/domain/featured-artist';
import { deleteRows, readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { FeaturedArtistRepository } from './featured-artist-repository';

// Contract: a featured row and the records it names on a real MongoDB. A
// row's artists are the artists whose `featuredArtistId` points at it; the
// public read names only public artists and drops a row whose artists are
// all hidden; a delete leaves its artists with no featured row. The window
// is set in 2001, which no other row shares. `count` reads every row, and
// other contract files write featured rows at the same time, so no count can
// be checked here; `featured-artist-filter.contract.spec.ts` proves its filter.
// Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const created: string[] = [];

const at = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
const IN_WINDOW = at('2001-06-01');
const published = { featuredOn: at('2001-01-01'), publishedOn: at('2001-01-01') };
/** Published, but featured only after the window, so no public read here sees it. */
const publishedLater = { featuredOn: at('2002-01-01'), publishedOn: at('2002-01-01') };

const artist = (publishedOn?: Date): Promise<string> =>
  seed('artist', { featuredArtistId: undefined, publishedOn });

const feature = async (data: CreateFeaturedArtistData): Promise<FeaturedArtist> => {
  const row = await FeaturedArtistRepository.create(data);
  created.push(row.id);
  return row;
};

const connect = (...ids: string[]): CreateFeaturedArtistData['artists'] => ({
  connect: ids.map((id) => ({ id })),
});

const featuredRowOf = async (artistId: string): Promise<string | null> =>
  (await readRow('artist', artistId, ['featuredArtistId'])).featuredArtistId;

const idsOf = (rows: Array<{ id: string }>): string[] => rows.map(({ id }) => id);

afterAll(async () => {
  await deleteRows('featuredArtist', { id: created });
  await removeSeeded();
});

describe('FeaturedArtistRepository (Docker Mongo contract)', () => {
  it('creates a row naming its artists, format files in track order and release', async () => {
    const releaseId = await seed('release', {});
    await seed('image', { releaseId, src: `${prefix}cover.webp` });
    const formatId = await seed('releaseDigitalFormat', { releaseId });
    await seed('releaseDigitalFormatFile', { formatId, trackNumber: 2 });
    await seed('releaseDigitalFormatFile', { formatId, trackNumber: 1 });
    const artistId = await artist(at('2001-01-01'));
    await seed('artistBioImage', {
      artistId,
      url: `${prefix}chosen`,
      alt: 'Live',
      displayOrder: 0,
    });
    await seed('artistBioImage', { artistId, url: `${prefix}pool` });

    const row = await feature({
      ...publishedLater,
      artists: connect(artistId),
      digitalFormat: { connect: { id: formatId } },
      release: { connect: { id: releaseId } },
    });

    expect({
      artists: row.artists.map(({ id, bioImages }) => ({ id, bioImages })),
      tracks: row.digitalFormat?.files.map(({ trackNumber }) => trackNumber),
      release: [row.release?.id, row.release?.images],
      pointsBack: await featuredRowOf(artistId),
    }).toEqual({
      artists: [
        {
          id: artistId,
          bioImages: [{ url: `${prefix}chosen`, alt: 'Live', isPrimary: false, displayOrder: 0 }],
        },
      ],
      tracks: [1, 2],
      release: [releaseId, [{ src: `${prefix}cover.webp` }]],
      pointsBack: row.id,
    });
  });

  it('replaces the artists on update, leaving a dropped artist on no row', async () => {
    const [kept, dropped, added] = [await artist(), await artist(), await artist()];
    const row = await feature({ artists: connect(kept, dropped) });

    const updated = await FeaturedArtistRepository.update(row.id, {
      artists: { set: [{ id: kept }, { id: added }] },
    });

    expect({
      artists: idsOf(updated.artists).sort(),
      rows: [await featuredRowOf(kept), await featuredRowOf(dropped), await featuredRowOf(added)],
    }).toEqual({ artists: [added, kept].sort(), rows: [row.id, null, row.id] });
  });

  it('shows the published rows in their window, naming public artists only', async () => {
    const shown = await artist(at('2001-01-01'));
    const mixed = await feature({
      ...published,
      position: 1,
      artists: connect(shown, await artist()),
    });
    const hiddenOnly = await feature({
      ...published,
      position: 0,
      artists: connect(await artist()),
    });
    const later = await feature({ ...published, position: 2, featuredOn: at('2001-02-01') });
    const earlier = await feature({ ...published, position: 2 });
    const unpublished = await feature({ ...published, publishedOn: null });
    const ended = await feature({ ...published, featuredUntil: at('2001-03-01') });

    const rows = await FeaturedArtistRepository.findFeatured(IN_WINDOW, 10);

    expect({
      rows: idsOf(rows),
      artists: idsOf(rows.find(({ id }) => id === mixed.id)?.artists ?? []),
      left: [hiddenOnly, unpublished, ended].map(({ id }) => idsOf(rows).includes(id)),
      taken: idsOf(await FeaturedArtistRepository.findFeatured(IN_WINDOW, 2)),
    }).toEqual({
      rows: [mixed.id, later.id, earlier.id],
      artists: [shown],
      left: [false, false, false],
      taken: [mixed.id, later.id],
    });
  });

  it('lists rows by name or description, whatever the case, and by publication', async () => {
    const term = `${prefix}zebra`;
    const named = await feature({ ...publishedLater, displayName: `${term} Name` });
    const described = await feature({ description: `about ${term}` });

    expect({
      both: idsOf(await FeaturedArtistRepository.findAll({ search: term.toUpperCase() })).sort(),
      drafts: idsOf(await FeaturedArtistRepository.findAll({ search: term, published: false })),
      published: idsOf(await FeaturedArtistRepository.findAll({ search: term, published: true })),
    }).toEqual({
      both: [named.id, described.id].sort(),
      drafts: [described.id],
      published: [named.id],
    });
  });

  it('deletes a row, answers it, and leaves its artists on no row', async () => {
    const artistId = await artist();
    const row = await feature({ artists: connect(artistId) });

    const deleted = await FeaturedArtistRepository.delete(row.id);

    expect({
      deleted: [deleted.id, idsOf(deleted.artists)],
      found: await FeaturedArtistRepository.findById(row.id),
      artistRow: await featuredRowOf(artistId),
    }).toEqual({ deleted: [row.id, [artistId]], found: null, artistRow: null });
  });

  it('sets the cover art alone', async () => {
    const row = await feature({ coverArt: 'old.webp', displayName: `${prefix}cover` });

    await FeaturedArtistRepository.updateCoverArt(row.id, 'new.webp');

    expect(await FeaturedArtistRepository.findById(row.id)).toEqual({
      ...row,
      coverArt: 'new.webp',
      updatedAt: expect.any(Date),
    });
  });

  it('throws NOT_FOUND when updating or deleting an id no row has', async () => {
    const missing = new ObjectId().toHexString();
    const notFound = { name: 'DataError', code: 'NOT_FOUND' };

    await expect(FeaturedArtistRepository.update(missing, { position: 1 })).rejects.toMatchObject(
      notFound
    );
    await expect(FeaturedArtistRepository.updateCoverArt(missing, 'x')).rejects.toMatchObject(
      notFound
    );
    await expect(FeaturedArtistRepository.delete(missing)).rejects.toMatchObject(notFound);
  });
});
