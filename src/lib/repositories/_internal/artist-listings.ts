/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The public artist listings, read with Mongoose: the artists index, the
 * playlist "By artist" search and the home search. Who matches is decided
 * by `artist-listing-filter.ts`; each read then attaches what its rows show.
 * None of their orders can be sorted in the database, so the matches are
 * read whole and ordered and sliced here (`artist-listing-order.ts`); there
 * are few of them, and ADR-0007 records the revisit trigger.
 */

import { projectionOf, toPartialRow, type Row } from '@fakefour/data-models';

import { dataModel } from '@/lib/mongoose';
import type {
  ArtistHomeSearchMatch,
  ArtistListFilters,
  ArtistListingFilters,
  ArtistListingRecord,
  ArtistSearchMatch,
} from '@/lib/types/domain/artist';

import {
  homeSearchFilter,
  listedArtistFilter,
  releaseCreditedFilter,
} from './artist-listing-filter';
import { compareByDisplayName, compareByNewest, compareVideoCredits } from './artist-listing-order';
import {
  bandNamesOf,
  cardImagesOf,
  firstCover,
  firstTrackKeys,
  liveVideosOf,
  releaseJoinsOf,
} from './artist-listing-relations';
import {
  HOME_VIDEO_FIELDS,
  LISTING_ARTIST_FIELDS,
  LISTING_CREDIT_FIELDS,
  LISTING_IMAGE_FIELDS,
  LISTING_NAME_FIELDS,
  LISTING_RELEASE_FIELDS,
  SEARCH_IMAGE_FIELDS,
} from './artist-public-fields';
import { creditsByRelease, imagesByRelease, playableFormatsByRelease } from './release-graph';
import { listedRelease } from './visibility';

const SEARCH_FIELDS = [...LISTING_NAME_FIELDS, 'slug'] as const;
const SEARCH_RELEASE_FIELDS = ['id', 'title', 'coverArt', 'publishedAt', 'deletedOn'] as const;

/** One page of `items`. */
const pageOf = <T>(items: T[], skip: number, take: number): T[] => items.slice(skip, skip + take);

/** The artists `filter` matches, read through `fields`. */
const artistsMatching = async <F extends keyof Row<'artist'> & string>(
  filter: object,
  fields: readonly F[]
): Promise<Array<Pick<Row<'artist'>, F>>> =>
  (await dataModel('artist').find(filter, projectionOf(fields)).lean()).map((artist) =>
    toPartialRow('artist', artist, fields)
  );

/** Each artist's release joins, each with its release from `releases`; a missing release is left out. */
const joinsWith = <R extends { id: string }>(
  joins: Array<Row<'artistRelease'>>,
  releases: R[]
): ((artistId: string) => Array<{ release: R }>) => {
  const byId = new Map(releases.map((release) => [release.id, release]));
  return (artistId) =>
    joins.flatMap((join) => {
      const release = join.artistId === artistId && byId.get(join.releaseId);
      return release ? [{ release }] : [];
    });
};

/** The releases with these ids that `filter` also matches, read through `fields`. */
const releasesMatching = async <F extends keyof Row<'release'> & string>(
  ids: string[],
  fields: readonly F[],
  filter: object = {}
): Promise<Array<Pick<Row<'release'>, F>>> =>
  (
    await dataModel('release')
      .find({ _id: { $in: ids }, ...filter }, projectionOf(fields))
      .lean()
  ).map((release) => toPartialRow('release', release, fields));

/**
 * One page of listed artists for the public `/artists` index (ADR-0022),
 * each with its card images, its public members and bands, every release
 * join with the release's playable first track and credit order, and the
 * release date of each live video for the "newest" order. One `now`
 * decides what is live for the whole read.
 */
export const listListed = async ({
  search,
  sort,
  skip,
  take,
}: ArtistListingFilters): Promise<ArtistListingRecord[]> => {
  const now = new Date();
  const artists = await artistsMatching(
    await listedArtistFilter(search, now),
    LISTING_ARTIST_FIELDS
  );
  const ids = artists.map(({ id }) => id);
  const [images, bands, joins, videos] = await Promise.all([
    cardImagesOf(ids, LISTING_IMAGE_FIELDS),
    bandNamesOf(ids),
    releaseJoinsOf(ids),
    liveVideosOf(ids, now, ['releasedOn']),
  ]);
  const releaseIds = joins.map(({ releaseId }) => releaseId);
  const [releases, formats, credits] = await Promise.all([
    releasesMatching(releaseIds, LISTING_RELEASE_FIELDS),
    playableFormatsByRelease(releaseIds),
    creditsByRelease(releaseIds, LISTING_CREDIT_FIELDS),
  ]);
  const releasesOf = joinsWith(
    joins,
    releases.map((release) => ({
      ...release,
      digitalFormats: firstTrackKeys(formats.get(release.id) ?? []),
      artistReleases: (credits.get(release.id) ?? []).map(({ artistId, artist }) => ({
        artistId,
        artist,
      })),
    }))
  );
  const records = artists.map((artist) => ({
    ...artist,
    bioImages: images.get(artist.id) ?? [],
    members: bands.members.get(artist.id) ?? [],
    memberOf: bands.memberOf.get(artist.id) ?? [],
    releases: releasesOf(artist.id),
    videoArtists: videos.get(artist.id) ?? [],
  }));
  return pageOf(
    records.sort(sort === 'alpha' ? compareByDisplayName : compareByNewest),
    skip,
    take
  );
};

/** A page of search matches with their card images, and the release joins to attach. */
interface SearchPage {
  page: Array<Pick<ArtistSearchMatch, (typeof SEARCH_FIELDS)[number] | 'bioImages'>>;
  ids: string[];
  joins: Array<Row<'artistRelease'>>;
  releaseIds: string[];
}

/** One page of `filter`'s matches in A–Z order, with their search card images. */
const searchPage = async (filter: object, skip: number, take: number): Promise<SearchPage> => {
  const matches = pageOf(
    (await artistsMatching(filter, SEARCH_FIELDS)).sort(compareByDisplayName),
    skip,
    take
  );
  const ids = matches.map(({ id }) => id);
  const [images, joins] = await Promise.all([
    cardImagesOf(ids, SEARCH_IMAGE_FIELDS),
    releaseJoinsOf(ids),
  ]);
  const page = matches.map((match) => ({ ...match, bioImages: images.get(match.id) ?? [] }));
  return { page, ids, joins, releaseIds: joins.map(({ releaseId }) => releaseId) };
};

/**
 * Search the artists holding a direct credit on a listed release (the
 * playlist "By artist" search), each with its card images and every release
 * join with the release's title and cover. Ordered by displayed name.
 */
export const searchPublished = async ({
  search,
  skip = 0,
  take = 50,
}: ArtistListFilters): Promise<ArtistSearchMatch[]> => {
  const { page, joins, releaseIds } = await searchPage(
    await releaseCreditedFilter(search),
    skip,
    take
  );
  const [releases, images] = await Promise.all([
    releasesMatching(releaseIds, SEARCH_RELEASE_FIELDS),
    imagesByRelease(releaseIds),
  ]);
  const releasesOf = joinsWith(
    joins,
    releases.map((release) => ({ ...release, images: firstCover(images.get(release.id) ?? []) }))
  );
  return page.map((match) => ({ ...match, releases: releasesOf(match.id) }));
};

/**
 * Search the home page's matches: public artists with a direct credit on a
 * playable listed release or a video credit on a live video, each with all
 * of its playable listed releases and all of its live videos (newest
 * first). One `now` decides what is live for the whole read.
 */
export const searchForHomeNav = async ({
  search,
  skip = 0,
  take = 50,
}: Pick<ArtistListFilters, 'search' | 'skip' | 'take'>): Promise<ArtistHomeSearchMatch[]> => {
  const now = new Date();
  const { page, ids, joins, releaseIds } = await searchPage(
    await homeSearchFilter(search, now),
    skip,
    take
  );
  const [releases, formats, images, videos] = await Promise.all([
    releasesMatching(releaseIds, ['id', 'title', 'coverArt', 'releasedOn'], listedRelease.filter),
    playableFormatsByRelease(releaseIds),
    imagesByRelease(releaseIds),
    liveVideosOf(ids, now, HOME_VIDEO_FIELDS),
  ]);
  const formatsOf = (id: string) => formats.get(id) ?? [];
  const playable = releases.filter(({ id }) => formatsOf(id).some(({ files }) => files.length > 0));
  const releasesOf = joinsWith(
    joins,
    playable.map((release) => ({
      ...release,
      images: firstCover(images.get(release.id) ?? []),
      digitalFormats: firstTrackKeys(formatsOf(release.id)),
    }))
  );
  return page.map((match) => ({
    ...match,
    releases: releasesOf(match.id),
    videoArtists: [...(videos.get(match.id) ?? [])].sort(compareVideoCredits),
  }));
};
