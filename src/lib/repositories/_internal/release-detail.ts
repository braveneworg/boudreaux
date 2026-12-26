/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The reads of one release with its relations: the admin's whole graph, the
 * view a delete answers for its S3 clean-up, and the public release page.
 */

import { toRow } from '@fakefour/data-models';

import { dataModel } from '@/lib/mongoose';
import type { ArtistScalars } from '@/lib/types/domain/artist';
import type {
  ArtistReleaseScalars,
  PublishedReleaseCredits,
  PublishedReleaseDetailRow,
  Release,
  ReleaseForDeletion,
} from '@/lib/types/domain/release';

import { withFiles } from './format-tracks';
import { playableFormatFilter } from './playable-formats';
import {
  creditedArtists,
  creditsByRelease,
  imagesByRelease,
  joinCredits,
  linksByRelease,
} from './release-graph';
import { releaseIdsCreditedTo } from './release-listing-filter';
import { listedRelease } from './visibility';

import type { ClientSession } from 'mongoose';

/** The name parts `getArtistDisplayName` reads, and the public gate fields. */
const DETAIL_ARTIST_FIELDS = [
  'id',
  'firstName',
  'middleName',
  'surname',
  'displayName',
  'title',
  'suffix',
  'publishedOn',
  'deletedOn',
] as const;

/** The credits of these releases in credit order, each with its whole artist: an admin read. */
export const wholeCreditsByRelease = (
  releaseIds: readonly string[],
  session: ClientSession | null = null
): Promise<Map<string, Array<ArtistReleaseScalars & { artist: ArtistScalars }>>> =>
  joinCredits(
    releaseIds,
    async (artistIds) => {
      const artists = await dataModel('artist')
        .find({ _id: { $in: artistIds } })
        .session(session)
        .lean();
      return new Map(artists.map((artist) => [String(artist._id), toRow('artist', artist)]));
    },
    session
  );

/**
 * The stored release with its images and every format, withdrawn ones
 * included, with files. Like {@link wholeRelease} it reads one relation
 * after another: a MongoDB transaction takes no parallel operations.
 */
export const releaseForDeletion = async (
  stored: unknown,
  session: ClientSession | null
): Promise<ReleaseForDeletion> => {
  const release = toRow('release', stored);
  const images = await imagesByRelease([release.id], session);
  const formats = await dataModel('releaseDigitalFormat')
    .find({ releaseId: release.id })
    .sort({ _id: 1 })
    .session(session)
    .lean();
  return {
    ...release,
    images: images.get(release.id) ?? [],
    digitalFormats: await withFiles(formats, session),
  };
};

/** The stored release with every relation, each in its order: the admin's read. */
export const wholeRelease = async (
  stored: unknown,
  session: ClientSession | null = null
): Promise<Release> => {
  const release = await releaseForDeletion(stored, session);
  const credits = await wholeCreditsByRelease([release.id], session);
  const links = await linksByRelease([release.id], session);
  return {
    ...release,
    artistReleases: credits.get(release.id) ?? [],
    releaseUrls: links.get(release.id) ?? [],
  };
};

/**
 * A listed release for the public page, or null. The artists are narrowed to
 * the names the player shows, and the only format is the playable one, with
 * its tracks in order. With an `artist` slug, only a release the public
 * artist holds a release credit on ({@link releaseIdsCreditedTo}).
 */
export const listedReleaseWithTracks = async (
  id: string,
  artist?: string
): Promise<PublishedReleaseDetailRow | null> => {
  const stored = await dataModel('release')
    .findOne({ _id: id, ...listedRelease.filter })
    .lean();
  if (!stored) return null;
  const release = toRow('release', stored);
  if (artist && !(await releaseIdsCreditedTo(artist)).includes(release.id)) return null;
  const [images, credits, formats, links] = await Promise.all([
    imagesByRelease([release.id]),
    creditsByRelease([release.id], DETAIL_ARTIST_FIELDS),
    dataModel('releaseDigitalFormat')
      .find({ releaseId: release.id, ...playableFormatFilter })
      .lean(),
    linksByRelease([release.id]),
  ]);
  return {
    ...release,
    images: images.get(release.id) ?? [],
    artistReleases: creditedArtists(credits, release.id),
    digitalFormats: await withFiles(formats),
    releaseUrls: links.get(release.id) ?? [],
  };
};

/** A listed release's full credit order, each artist's slug and gate fields; null when not listed. */
export const listedReleaseCredits = async (id: string): Promise<PublishedReleaseCredits | null> => {
  const listed = await dataModel('release').exists({ _id: id, ...listedRelease.filter });
  if (!listed) return null;
  // The stored id, not the caller's, which may be in capitals.
  const releaseId = String(listed._id);
  const credits = await creditsByRelease([releaseId], ['slug', 'publishedOn', 'deletedOn']);
  return { artistReleases: creditedArtists(credits, releaseId) };
};
