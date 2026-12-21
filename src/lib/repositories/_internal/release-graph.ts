/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The relations a public read loads for many releases at once, read with
 * Mongoose: one query per relation for every release, grouped by release.
 * Each public read builds its release projection from these, so the rules
 * they carry hold on every public surface: the credits come in credit
 * order, and the only format is the playable one, with its first track.
 */

import { dataModel } from '@/lib/mongoose';
import type { PublicArtistRelease } from '@/lib/types/domain/artist';
import type { ReleaseDigitalFormatRecord, ReleaseUrlRecord } from '@/lib/types/domain/release';

import { ARTIST_CREDIT_FIELDS } from './artist-public-fields';
import { creditSort } from './credit-order';
import { groupBy } from './group-by';
import { playableFormatFilter } from './playable-formats';
import { projectionOf, toPartialRow, toRow, type Row } from './stored-rows';

import type { ClientSession } from 'mongoose';

/** The caller's transaction, or null outside one. */
type Session = ClientSession | null;

type ArtistField = keyof Row<'artist'> & string;

/** A credit with its artist read through `fields`. */
export type CreditWith<F extends ArtistField> = Row<'artistRelease'> & {
  artist: Pick<Row<'artist'>, F>;
};

/** The distinct ids in `ids`. */
const distinct = (ids: readonly string[]): string[] => [...new Set(ids)];

/**
 * The credits of these releases in credit order, each with its artist as
 * `readArtists` answers it, by id. Hidden artists are kept: a public read
 * derives each release's credit from the full order (ADR-0015). A credit
 * whose artist is not stored is left out, where Prisma failed the whole read.
 */
export const joinCredits = async <A extends object>(
  releaseIds: readonly string[],
  readArtists: (artistIds: string[]) => Promise<Map<string, A>>,
  session: Session = null
): Promise<Map<string, Array<Row<'artistRelease'> & { artist: A }>>> => {
  const credits = (
    await dataModel('artistRelease')
      .find({ releaseId: { $in: releaseIds } })
      .sort(creditSort)
      .session(session)
      .lean()
  ).map((credit) => toRow('artistRelease', credit));
  const artistById = await readArtists(distinct(credits.map(({ artistId }) => artistId)));
  return groupBy(
    credits.flatMap((credit) => {
      const artist = artistById.get(credit.artistId);
      return artist ? [{ ...credit, artist }] : [];
    }),
    ({ releaseId }) => releaseId
  );
};

/** The credits of these releases ({@link joinCredits}), each artist read through `fields`. */
export const creditsByRelease = <F extends ArtistField>(
  releaseIds: readonly string[],
  fields: readonly F[]
): Promise<Map<string, Array<CreditWith<F>>>> =>
  joinCredits(releaseIds, async (artistIds) => {
    const artists = await dataModel('artist')
      .find({ _id: { $in: artistIds } }, projectionOf(fields))
      .lean();
    return new Map(
      artists.map((artist) => [String(artist._id), toPartialRow('artist', artist, fields)])
    );
  });

/** The artists a release credits, in credit order, each in the shape the public payloads nest them. */
export const creditedArtists = <A>(
  creditsByReleaseId: ReadonlyMap<string, ReadonlyArray<{ artist: A }>>,
  releaseId: string
): Array<{ artist: A }> =>
  (creditsByReleaseId.get(releaseId) ?? []).map(({ artist }) => ({ artist }));

/**
 * The first track of each of these formats, by format id: lowest track
 * number, then oldest. A format with no track has no entry.
 *
 * @param storedIds - The formats' ids as `lean()` read them; a pipeline is
 * not cast by the schema, so it matches on the stored ObjectIds.
 */
export const firstFilesByFormat = async (
  storedIds: readonly unknown[]
): Promise<Map<string, Row<'releaseDigitalFormatFile'>>> => {
  const firstFiles = await dataModel('releaseDigitalFormatFile').aggregate<{ first: unknown }>([
    { $match: { formatId: { $in: storedIds } } },
    { $sort: { formatId: 1, trackNumber: 1, _id: 1 } },
    { $group: { _id: '$formatId', first: { $first: '$$ROOT' } } },
  ]);
  return new Map(
    firstFiles.map(({ first }) => {
      const file = toRow('releaseDigitalFormatFile', first);
      return [file.formatId, file];
    })
  );
};

/**
 * The playable format of each of these releases with its first track only:
 * the listening modal loads the full track list itself. A format with no
 * track carries none.
 */
export const playableFormatsByRelease = async (
  releaseIds: readonly string[]
): Promise<Map<string, ReleaseDigitalFormatRecord[]>> => {
  const storedFormats = await dataModel('releaseDigitalFormat')
    .find({ releaseId: { $in: releaseIds }, ...playableFormatFilter })
    .sort({ _id: 1 })
    .lean();
  const fileByFormat = await firstFilesByFormat(storedFormats.map(({ _id }) => _id));
  return groupBy(
    storedFormats.map((stored) => {
      const format = toRow('releaseDigitalFormat', stored);
      const file = fileByFormat.get(format.id);
      return { ...format, files: file ? [file] : [] };
    }),
    ({ releaseId }) => releaseId
  );
};

/** The images of these releases, each release's in sort order. */
export const imagesByRelease = async (
  releaseIds: readonly string[],
  session: Session = null
): Promise<Map<string, Array<Row<'image'>>>> =>
  groupBy(
    (
      await dataModel('image')
        .find({ releaseId: { $in: releaseIds } })
        .sort({ sortOrder: 1, _id: 1 })
        .session(session)
        .lean()
    ).map((image) => toRow('image', image)),
    ({ releaseId }) => releaseId
  );

/** The links of these releases, each with its url; a link whose url is not stored is left out. */
export const linksByRelease = async (
  releaseIds: readonly string[],
  session: Session = null
): Promise<Map<string, ReleaseUrlRecord[]>> => {
  const links = (
    await dataModel('releaseUrl')
      .find({ releaseId: { $in: releaseIds } })
      .session(session)
      .lean()
  ).map((link) => toRow('releaseUrl', link));
  const urls = await dataModel('url')
    .find({ _id: { $in: distinct(links.map(({ urlId }) => urlId)) } })
    .session(session)
    .lean();
  const urlById = new Map(urls.map((url) => [String(url._id), toRow('url', url)]));
  return groupBy(
    links.flatMap((link) => {
      const url = urlById.get(link.urlId);
      return url ? [{ ...link, url }] : [];
    }),
    ({ releaseId }) => releaseId
  );
};

/**
 * The public media graph of each of these releases, by id: its scalars, its
 * images, the full credit order with each artist's public credit fields,
 * the playable format with its first track, and its links.
 */
export const publicReleaseGraphs = async (
  releaseIds: readonly string[]
): Promise<Map<string, PublicArtistRelease>> => {
  const ids = distinct(releaseIds);
  const [releases, images, credits, formats, links] = await Promise.all([
    dataModel('release')
      .find({ _id: { $in: ids } })
      .lean(),
    imagesByRelease(ids),
    creditsByRelease(ids, ARTIST_CREDIT_FIELDS),
    playableFormatsByRelease(ids),
    linksByRelease(ids),
  ]);
  return new Map(
    releases.map((stored) => {
      const release = toRow('release', stored);
      return [
        release.id,
        {
          ...release,
          images: images.get(release.id) ?? [],
          artistReleases: credits.get(release.id) ?? [],
          digitalFormats: formats.get(release.id) ?? [],
          releaseUrls: links.get(release.id) ?? [],
        },
      ];
    })
  );
};
