/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The fields each public artist read projects, as lists a Mongoose query
 * reads with `projectionOf` and `toPartialRow`. Each list is drift-guarded
 * against the domain type it fills, so a field added to one without the
 * other fails typecheck. No list names a private artist field (#765).
 */

import type {
  ArtistCreditScalars,
  ArtistHomeSearchVideoRecord,
  ArtistListingBioImage,
  ArtistListingName,
  ArtistListingRecord,
  ArtistListingReleaseRecord,
  ArtistPageBioImageRecord,
  ArtistPublicScalars,
  ArtistSearchBioImage,
} from '@/lib/types/domain/artist';

import type { AssertExact } from './drift';
import type { Row } from '@fakefour/data-models';

/** A related artist's name on a listing row or a search match. */
export const LISTING_NAME_FIELDS = [
  'id',
  'displayName',
  'firstName',
  'middleName',
  'surname',
  'title',
  'suffix',
] as const;

/** An artist on a public graph that is not the page artist: no bio (#765). */
export const ARTIST_CREDIT_FIELDS = [
  ...LISTING_NAME_FIELDS,
  'akaNames',
  'slug',
  'genres',
  'bornOn',
  'diedOn',
  'formedOn',
  'publishedOn',
  'createdAt',
  'updatedAt',
  'deletedOn',
  'deactivatedAt',
  'reactivatedAt',
  'tags',
  'isPseudonymous',
  'instruments',
  'featuredArtistId',
] as const;

/** The page artist: the credit fields, its bios and its curated links. */
export const ARTIST_PAGE_FIELDS = [
  ...ARTIST_CREDIT_FIELDS,
  'bio',
  'shortBio',
  'altBio',
  'bioGeneratedAt',
  'bioModel',
  'bioStatus',
  'links',
] as const;

/** An artists index row's own fields: never a contact field. */
export const LISTING_ARTIST_FIELDS = [
  ...LISTING_NAME_FIELDS,
  'slug',
  'akaNames',
  'genres',
  'instruments',
  'shortBio',
  'bornOn',
  'diedOn',
  'formedOn',
] as const;

/** A credited artist on an index row's release: its name, slug and public gate. */
export const LISTING_CREDIT_FIELDS = [
  'id',
  'firstName',
  'surname',
  'displayName',
  'slug',
  'publishedOn',
  'deletedOn',
] as const;

/** A bio image on the artist page. */
export const PAGE_IMAGE_FIELDS = [
  'id',
  'url',
  'thumbnailUrl',
  'alt',
  'title',
  'attribution',
  'license',
  'sourceUrl',
  'width',
  'height',
  'isPrimary',
  'displayOrder',
] as const;

/** A bio image on an artists index card. */
export const LISTING_IMAGE_FIELDS = [
  'id',
  'url',
  'thumbnailUrl',
  'title',
  'attribution',
  'license',
  'licenseUrl',
  'sourceUrl',
  'alt',
  'isPrimary',
  'displayOrder',
] as const;

/** A bio image behind a search match's thumbnail. */
export const SEARCH_IMAGE_FIELDS = [
  'url',
  'thumbnailUrl',
  'alt',
  'isPrimary',
  'displayOrder',
] as const;

/** A release on an artists index row, before its formats and credits. */
export const LISTING_RELEASE_FIELDS = [
  'id',
  'title',
  'releasedOn',
  'publishedAt',
  'deletedOn',
] as const;

/** A video on a home search match. */
export const HOME_VIDEO_FIELDS = [
  'id',
  'title',
  'posterUrl',
  'releasedOn',
  'durationSeconds',
  's3Key',
] as const;

type Fields<K extends keyof Row<'artist'>> = Pick<Row<'artist'>, K>;
type ImageFields<K extends keyof Row<'artistBioImage'>> = Pick<Row<'artistBioImage'>, K>;

type _NameDrift = AssertExact<ArtistListingName, Fields<(typeof LISTING_NAME_FIELDS)[number]>>;
type _CreditDrift = AssertExact<ArtistCreditScalars, Fields<(typeof ARTIST_CREDIT_FIELDS)[number]>>;
type _PageDrift = AssertExact<ArtistPublicScalars, Fields<(typeof ARTIST_PAGE_FIELDS)[number]>>;
type _ListingDrift = AssertExact<
  Omit<ArtistListingRecord, 'bioImages' | 'members' | 'memberOf' | 'releases' | 'videoArtists'>,
  Fields<(typeof LISTING_ARTIST_FIELDS)[number]>
>;
type _ListingCreditDrift = AssertExact<
  ArtistListingReleaseRecord['artistReleases'][number]['artist'],
  Fields<(typeof LISTING_CREDIT_FIELDS)[number]>
>;
type _PageImageDrift = AssertExact<
  ArtistPageBioImageRecord,
  ImageFields<(typeof PAGE_IMAGE_FIELDS)[number]>
>;
type _ListingImageDrift = AssertExact<
  ArtistListingBioImage,
  ImageFields<(typeof LISTING_IMAGE_FIELDS)[number]>
>;
type _SearchImageDrift = AssertExact<
  ArtistSearchBioImage,
  ImageFields<(typeof SEARCH_IMAGE_FIELDS)[number]>
>;
type _ListingReleaseDrift = AssertExact<
  Omit<ArtistListingReleaseRecord, 'digitalFormats' | 'artistReleases'>,
  Pick<Row<'release'>, (typeof LISTING_RELEASE_FIELDS)[number]>
>;
type _HomeVideoDrift = AssertExact<
  ArtistHomeSearchVideoRecord,
  Pick<Row<'video'>, (typeof HOME_VIDEO_FIELDS)[number]>
>;
const _nameDrift: _NameDrift = true;
const _creditDrift: _CreditDrift = true;
const _pageDrift: _PageDrift = true;
const _listingDrift: _ListingDrift = true;
const _listingCreditDrift: _ListingCreditDrift = true;
const _pageImageDrift: _PageImageDrift = true;
const _listingImageDrift: _ListingImageDrift = true;
const _searchImageDrift: _SearchImageDrift = true;
const _listingReleaseDrift: _ListingReleaseDrift = true;
const _homeVideoDrift: _HomeVideoDrift = true;
