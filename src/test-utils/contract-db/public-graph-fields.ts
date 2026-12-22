/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The fields each level of a public read's graph carries, written out so a
 * contract spec pins the projection with `keysOf` and `fieldsOf`
 * (`graph-shape.ts`).
 */

/** An artist as a public graph credits it: public scalars, no bio (#765). */
export const CREDIT_FIELDS = [
  'id',
  'firstName',
  'middleName',
  'surname',
  'akaNames',
  'displayName',
  'title',
  'suffix',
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
];
/** The fields only the page artist carries beside {@link CREDIT_FIELDS}. */
export const PAGE_ONLY_FIELDS = [
  'bio',
  'shortBio',
  'altBio',
  'bioGeneratedAt',
  'bioModel',
  'bioStatus',
  'links',
];
/** A bio image as the artist page reads it. */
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
];
/** Every release scalar. */
export const RELEASE_FIELDS = [
  'id',
  'title',
  'labels',
  'releasedOn',
  'catalogNumber',
  'coverArt',
  'description',
  'downloadUrls',
  'formats',
  'extendedData',
  'notes',
  'executiveProducedBy',
  'coProducedBy',
  'masteredBy',
  'mixedBy',
  'recordedBy',
  'artBy',
  'designBy',
  'photographyBy',
  'linerNotesBy',
  'imageTypes',
  'variants',
  'createdAt',
  'updatedAt',
  'deletedOn',
  'publishedAt',
  'featuredOn',
  'featuredUntil',
  'featuredDescription',
  'tagId',
  'suggestedPrice',
];
/** The relations of a release in the public media graph. */
export const RELEASE_RELATIONS = ['images', 'artistReleases', 'digitalFormats', 'releaseUrls'];
/** Every release image scalar. */
export const IMAGE_FIELDS = [
  'id',
  'caption',
  'releaseId',
  'createdAt',
  'updatedAt',
  'src',
  'altText',
  'sortOrder',
  'urlId',
];
/** Every digital format scalar. */
export const FORMAT_FIELDS = [
  'id',
  'releaseId',
  'formatType',
  's3Key',
  'fileName',
  'fileSize',
  'mimeType',
  'trackCount',
  'totalFileSize',
  'checksum',
  'deletedAt',
  'uploadedAt',
  'createdAt',
  'updatedAt',
];
/** Every digital format file scalar. */
export const FILE_FIELDS = [
  'id',
  'formatId',
  'trackNumber',
  'title',
  'duration',
  's3Key',
  'fileName',
  'fileSize',
  'mimeType',
  'checksum',
  'uploadedAt',
  'createdAt',
  'updatedAt',
];
/** Every url scalar. */
export const URL_FIELDS = ['id', 'artistId', 'releaseId', 'platform', 'url'];

/** A related artist's name on a listing row or a search match. */
export const LISTING_NAME_FIELDS = [
  'id',
  'displayName',
  'firstName',
  'middleName',
  'surname',
  'title',
  'suffix',
];

/** A bio image as an artists index card reads it. */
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
];
