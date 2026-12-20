/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The admin's artist payload: each artist's scalars with its labels, its
 * platform urls and its release credits, each credit carrying its release.
 * Read with one query per relation for the whole page of artists.
 */

import { dataModel } from '@/lib/mongoose';
import type { Artist, ArtistLabelRecord, ArtistScalars } from '@/lib/types/domain/artist';
import type { ArtistReleaseScalars, ReleaseScalars } from '@/lib/types/domain/release';
import type { UrlRecord } from '@/lib/types/domain/url';

import { toRow, type Row } from './stored-rows';

import type { AssertExact } from './drift';

// Drift guards: fail typecheck if a domain record diverges from its stored row.
type _ArtistScalarsDrift = AssertExact<ArtistScalars, Row<'artist'>>;
type _ArtistLabelDrift = AssertExact<ArtistLabelRecord, Row<'artistLabel'>>;
type _ArtistReleaseDrift = AssertExact<ArtistReleaseScalars, Row<'artistRelease'>>;
type _ReleaseScalarsDrift = AssertExact<ReleaseScalars, Row<'release'>>;
type _UrlDrift = AssertExact<UrlRecord, Row<'url'>>;
const _artistScalarsDrift: _ArtistScalarsDrift = true;
const _artistLabelDrift: _ArtistLabelDrift = true;
const _artistReleaseDrift: _ArtistReleaseDrift = true;
const _releaseScalarsDrift: _ReleaseScalarsDrift = true;
const _urlDrift: _UrlDrift = true;

/** The rows of `rows` grouped by their artist. */
const byArtist = <R extends { artistId: string | null }>(rows: R[]): Map<string, R[]> => {
  const grouped = new Map<string, R[]>();
  for (const row of rows) {
    if (row.artistId === null) continue;
    grouped.set(row.artistId, [...(grouped.get(row.artistId) ?? []), row]);
  }
  return grouped;
};

/**
 * Reads the admin relations of the given artists, one query per relation,
 * and answers the function that relates one of them. A credit whose release
 * is not stored is left out, where Prisma failed the whole read.
 */
const adminRelationsOf = async (
  artistIds: string[]
): Promise<(artist: ArtistScalars) => Artist> => {
  const ofArtists = { artistId: { $in: artistIds } };
  const [labels, urls, credits] = await Promise.all([
    dataModel('artistLabel').find(ofArtists).sort({ _id: 1 }).lean(),
    dataModel('url').find(ofArtists).sort({ _id: 1 }).lean(),
    dataModel('artistRelease').find(ofArtists).sort({ _id: 1 }).lean(),
  ]);
  const creditRows = credits.map((credit) => toRow('artistRelease', credit));
  const releases = await dataModel('release')
    .find({ _id: { $in: creditRows.map(({ releaseId }) => releaseId) } })
    .lean();
  const releaseById = new Map(
    releases.map((release) => [String(release._id), toRow('release', release)])
  );
  const labelsOf = byArtist(labels.map((label) => toRow('artistLabel', label)));
  const urlsOf = byArtist(urls.map((url) => toRow('url', url)));
  const creditsOf = byArtist(
    creditRows.flatMap((credit) => {
      const release = releaseById.get(credit.releaseId);
      return release ? [{ ...credit, release }] : [];
    })
  );
  return (artist) => ({
    ...artist,
    labels: labelsOf.get(artist.id) ?? [],
    urls: urlsOf.get(artist.id) ?? [],
    releases: creditsOf.get(artist.id) ?? [],
  });
};

/** The given artists with their admin relations, in the order given. */
export const withAdminRelations = async (artists: ArtistScalars[]): Promise<Artist[]> =>
  artists.map(await adminRelationsOf(artists.map(({ id }) => id)));

/** One artist with its admin relations: the admin payload. */
export const withAdminRelationsOf = async (artist: ArtistScalars): Promise<Artist> =>
  (await adminRelationsOf([artist.id]))(artist);
