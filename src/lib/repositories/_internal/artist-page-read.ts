/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The public artist page's read, with Mongoose: the page artist, its
 * display-image candidates, and the release graph of its own releases and
 * of every band it belongs to.
 */

import { dataModel } from '@/lib/mongoose';
import type {
  ArtistCreditScalars,
  ArtistReleaseGraphRow,
  ArtistWithReleaseGraph,
} from '@/lib/types/domain/artist';

import {
  ARTIST_CREDIT_FIELDS,
  ARTIST_PAGE_FIELDS,
  PAGE_IMAGE_FIELDS,
} from './artist-public-fields';
import { bioImageFilter } from './bio-media-filter';
import { groupBy } from './group-by';
import { publicReleaseGraphs } from './release-graph';
import { projectionOf, toPartialRow, toRow } from './stored-rows';
import { publicArtist } from './visibility';

/** The bands with these ids, each with the public credit fields. */
const bandsById = async (ids: string[]): Promise<Map<string, ArtistCreditScalars>> =>
  new Map(
    (
      await dataModel('artist')
        .find({ _id: { $in: ids } }, projectionOf(ARTIST_CREDIT_FIELDS))
        .lean()
    ).map((band) => [String(band._id), toPartialRow('artist', band, ARTIST_CREDIT_FIELDS)])
  );

/**
 * The release joins of these artists, each with its release's public graph;
 * a join whose release is not stored is left out, where Prisma failed the
 * whole read.
 */
const releaseJoinsOf = async (
  artistIds: string[]
): Promise<Map<string, ArtistReleaseGraphRow[]>> => {
  const joins = (
    await dataModel('artistRelease')
      .find({ artistId: { $in: artistIds } })
      .lean()
  ).map((join) => toRow('artistRelease', join));
  const graphs = await publicReleaseGraphs(joins.map(({ releaseId }) => releaseId));
  return groupBy(
    joins.flatMap((join) => {
      const release = graphs.get(join.releaseId);
      return release ? [{ ...join, release }] : [];
    }),
    ({ artistId }) => artistId
  );
};

/**
 * Find a public artist by slug with the public scalars, the bio images the
 * page can show in pool order, and the full release graph of its own
 * releases and of every band it belongs to, hidden bands included: the page
 * model drops them. Only the page artist carries its bio; every other
 * artist on the graph carries the public credit fields. `null` when no
 * public artist has the slug (#786).
 */
export const findPublishedBySlugWithReleases = async (
  slug: string
): Promise<ArtistWithReleaseGraph | null> => {
  const stored = await dataModel('artist')
    .findOne({ slug, ...publicArtist.filter }, projectionOf(ARTIST_PAGE_FIELDS))
    .lean();
  if (!stored) return null;
  const artist = toPartialRow('artist', stored, ARTIST_PAGE_FIELDS);
  const [images, memberships] = await Promise.all([
    dataModel('artistBioImage')
      .find(
        { artistId: artist.id, ...bioImageFilter.pageCandidate },
        projectionOf(PAGE_IMAGE_FIELDS)
      )
      .sort({ sortOrder: 1, _id: 1 })
      .lean(),
    dataModel('artistMember').find({ memberId: artist.id }).lean(),
  ]);
  const memberOf = memberships.map((membership) => toRow('artistMember', membership));
  const bandIds = memberOf.map(({ artistId }) => artistId);
  const [bands, releaseJoins] = await Promise.all([
    bandsById(bandIds),
    releaseJoinsOf([artist.id, ...bandIds]),
  ]);
  return {
    ...artist,
    bioImages: images.map((image) => toPartialRow('artistBioImage', image, PAGE_IMAGE_FIELDS)),
    releases: releaseJoins.get(artist.id) ?? [],
    memberOf: memberOf.flatMap((membership) => {
      const band = bands.get(membership.artistId);
      return band
        ? [{ ...membership, artist: { ...band, releases: releaseJoins.get(band.id) ?? [] } }]
        : [];
    }),
  };
};
