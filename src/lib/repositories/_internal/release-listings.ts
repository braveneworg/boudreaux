/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The reads of many releases: the admin's listing and the public's. */

import { dataModel } from '@/lib/mongoose';
import type {
  PublishedReleaseFilters,
  PublishedReleaseListingRow,
  ReleaseCoverSource,
  ReleaseListFilters,
  ReleaseListItem,
} from '@/lib/types/domain/release';
import { publicCredits } from '@/lib/utils/artist-release-credits';

import { wholeCreditsByRelease } from './release-detail';
import {
  creditsByRelease,
  imagesByRelease,
  linksByRelease,
  playableFormatsByRelease,
} from './release-graph';
import {
  adminListingFilter,
  publicListingFilter,
  releaseIdsCrediting,
} from './release-listing-filter';
import { projectionOf, toPartialRow, toRow } from './stored-rows';
import { listedRelease } from './visibility';

/** How many covers an admin listing row carries. */
const ADMIN_COVERS = 3;

const LISTING_FIELDS = [
  'id',
  'title',
  'coverArt',
  'releasedOn',
  'description',
  'formats',
  'catalogNumber',
] as const;

/** A listed artist's name and public gate; the slug feeds the home grid's fallback title links. */
const LISTING_ARTIST_FIELDS = [
  'id',
  'firstName',
  'surname',
  'displayName',
  'slug',
  'publishedOn',
  'deletedOn',
] as const;

const COVER_FIELDS = ['id', 'title', 'releasedOn'] as const;

/**
 * A page of the admin listing, newest stored first. The grid renders the
 * scalars, the covers and the album artist's name, so formats, files and
 * links are not read.
 */
export const adminListing = async (filters: ReleaseListFilters): Promise<ReleaseListItem[]> => {
  const { skip = 0, take = 50 } = filters;
  const releases = (
    await dataModel('release')
      .find(await adminListingFilter(filters))
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(take)
      .lean()
  ).map((release) => toRow('release', release));
  const ids = releases.map(({ id }) => id);
  const [images, credits] = await Promise.all([imagesByRelease(ids), wholeCreditsByRelease(ids)]);
  return releases.map((release) => ({
    ...release,
    images: (images.get(release.id) ?? []).slice(0, ADMIN_COVERS),
    artistReleases: credits.get(release.id) ?? [],
  }));
};

/**
 * A page of the public listing, newest released first. The sort names the
 * indexed field alone: `check-query-plans` holds it to that index. Each row
 * carries its full credit order with the artists' public gate fields, and
 * the service applies the byline rule before it reaches a payload, so a
 * hidden album artist leaves the byline empty instead of handing it to the
 * next credit (ADR-0015).
 */
export const publicListing = async (
  filters: PublishedReleaseFilters
): Promise<PublishedReleaseListingRow[]> => {
  const { skip = 0, take = 24 } = filters;
  const releases = (
    await dataModel('release')
      .find(await publicListingFilter(filters), projectionOf(LISTING_FIELDS))
      .sort({ releasedOn: -1 })
      .skip(skip)
      .limit(take)
      .lean()
  ).map((release) => toPartialRow('release', release, LISTING_FIELDS));
  const ids = releases.map(({ id }) => id);
  const [images, credits, formats, links] = await Promise.all([
    imagesByRelease(ids),
    creditsByRelease(ids, LISTING_ARTIST_FIELDS),
    playableFormatsByRelease(ids),
    linksByRelease(ids),
  ]);
  return releases.map((release) => ({
    ...release,
    images: (images.get(release.id) ?? [])
      .slice(0, 1)
      .map(({ src, altText }) => ({ src, altText })),
    artistReleases: (credits.get(release.id) ?? []).map(({ artist }) => ({ artist })),
    releaseUrls: (links.get(release.id) ?? []).map(({ url: { platform, url } }) => ({
      url: { platform, url },
    })),
    digitalFormats: (formats.get(release.id) ?? []).map(({ files }) => ({
      files: files.map(({ s3Key }) => ({ s3Key })),
    })),
  }));
};

/**
 * The listed releases whose byline names nobody: the first credit in stored
 * order is a hidden artist, or there is no credit at all. Decided by
 * `publicCredits`, the rule every public release read applies (ADR-0015).
 */
export const releaseIdsWithoutByline = async (): Promise<string[]> => {
  const listed: unknown[] = await dataModel('release').distinct('_id', listedRelease.filter);
  const ids = listed.map(String);
  const credits = await creditsByRelease(ids, ['publishedOn', 'deletedOn']);
  return ids.filter((id) => publicCredits(credits.get(id) ?? []).albumArtist === null);
};

/** The listed releases crediting this artist, newest first, each with its first cover. */
export const coversOfArtist = async (artistId: string): Promise<ReleaseCoverSource[]> => {
  const releases = (
    await dataModel('release')
      .find(
        { _id: { $in: await releaseIdsCrediting([artistId]) }, ...listedRelease.filter },
        projectionOf(COVER_FIELDS)
      )
      .sort({ releasedOn: -1 })
      .lean()
  ).map((release) => toPartialRow('release', release, COVER_FIELDS));
  const images = await imagesByRelease(releases.map(({ id }) => id));
  return releases.map((release) => ({
    ...release,
    coverUrl: images.get(release.id)?.at(0)?.src ?? null,
  }));
};
