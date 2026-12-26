/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The relations the public artist listings attach to each match, read with
 * Mongoose for every match at once: card images, the public band names,
 * release joins and live videos, each grouped by artist.
 */

import { projectionOf, toPartialRow, toRow, type Row } from '@fakefour/data-models';

import { dataModel } from '@/lib/mongoose';
import type { ArtistListingName } from '@/lib/types/domain/artist';
import type { ReleaseDigitalFormatRecord } from '@/lib/types/domain/release';

import { LISTING_NAME_FIELDS } from './artist-public-fields';
import { bioImageFilter } from './bio-media-filter';
import { groupBy } from './group-by';
import { publicVideoFilter } from './video-filter';
import { publicArtist } from './visibility';

type ImageField = keyof Row<'artistBioImage'> & string;
type VideoField = keyof Row<'video'> & string;

/** `items` grouped by the key each gives, each item mapped to what its group holds. */
const groupedAs = <T, V>(
  items: readonly T[],
  keyOf: (item: T) => string,
  valueOf: (item: T) => V
): Map<string, V[]> =>
  new Map([...groupBy(items, keyOf)].map(([key, group]) => [key, group.map(valueOf)]));

/** Each artist's card images, read through `fields`: chosen or suggested rows, in pool order. */
export const cardImagesOf = async <F extends ImageField>(
  artistIds: string[],
  fields: readonly F[]
): Promise<Map<string, Array<Pick<Row<'artistBioImage'>, F>>>> => {
  const images = await dataModel('artistBioImage')
    .find(
      { artistId: { $in: artistIds }, ...bioImageFilter.displayCandidate },
      projectionOf([...fields, 'artistId'])
    )
    .sort({ sortOrder: 1, _id: 1 })
    .lean();
  return groupedAs(
    images,
    ({ artistId }) => String(artistId),
    (image) => toPartialRow('artistBioImage', image, fields)
  );
};

/** Each artist's public members and the public bands it belongs to, by name. */
export const bandNamesOf = async (
  artistIds: string[]
): Promise<{
  members: Map<string, Array<{ member: ArtistListingName }>>;
  memberOf: Map<string, Array<{ artist: ArtistListingName }>>;
}> => {
  const memberships = (
    await dataModel('artistMember')
      .find({ $or: [{ artistId: { $in: artistIds } }, { memberId: { $in: artistIds } }] })
      .lean()
  ).map((membership) => toRow('artistMember', membership));
  const named = await dataModel('artist')
    .find(
      {
        _id: {
          $in: [...new Set(memberships.flatMap(({ artistId, memberId }) => [artistId, memberId]))],
        },
        ...publicArtist.filter,
      },
      projectionOf(LISTING_NAME_FIELDS)
    )
    .lean();
  const nameById = new Map(
    named.map((artist) => [String(artist._id), toPartialRow('artist', artist, LISTING_NAME_FIELDS)])
  );
  const ours = new Set(artistIds);
  return {
    members: groupedAs(
      memberships.flatMap(({ artistId, memberId }) => {
        const member = nameById.get(memberId);
        return ours.has(artistId) && member ? [{ artistId, member }] : [];
      }),
      ({ artistId }) => artistId,
      ({ member }) => ({ member })
    ),
    memberOf: groupedAs(
      memberships.flatMap(({ artistId, memberId }) => {
        const artist = nameById.get(artistId);
        return ours.has(memberId) && artist ? [{ memberId, artist }] : [];
      }),
      ({ memberId }) => memberId,
      ({ artist }) => ({ artist })
    ),
  };
};

/** The release joins of these artists. */
export const releaseJoinsOf = async (artistIds: string[]): Promise<Array<Row<'artistRelease'>>> =>
  (
    await dataModel('artistRelease')
      .find({ artistId: { $in: artistIds } })
      .lean()
  ).map((join) => toRow('artistRelease', join));

/** Each artist's video credits on videos live at `now`, each video read through `fields`. */
export const liveVideosOf = async <F extends VideoField>(
  artistIds: string[],
  now: Date,
  fields: readonly F[]
): Promise<Map<string, Array<{ video: Pick<Row<'video'>, F> }>>> => {
  const credits = (
    await dataModel('videoArtist')
      .find({ artistId: { $in: artistIds } })
      .lean()
  ).map((credit) => toRow('videoArtist', credit));
  const videos = await dataModel('video')
    .find(
      { _id: { $in: credits.map(({ videoId }) => videoId) }, ...publicVideoFilter(now) },
      projectionOf(fields)
    )
    .lean();
  const videoById = new Map(
    videos.map((video) => [String(video._id), toPartialRow('video', video, fields)])
  );
  return groupedAs(
    credits.flatMap(({ artistId, videoId }) => {
      const video = videoById.get(videoId);
      return video ? [{ artistId, video }] : [];
    }),
    ({ artistId }) => artistId,
    ({ video }) => ({ video })
  );
};

/** A release's playable formats as a listing reads them: each one's first track key. */
export const firstTrackKeys = (
  formats: readonly ReleaseDigitalFormatRecord[]
): Array<{ files: Array<{ s3Key: string }> }> =>
  formats.map(({ files }) => ({ files: files.map(({ s3Key }) => ({ s3Key })) }));

/** A release's cover image as a search row reads it: the first by sort order. */
export const firstCover = (
  images: ReadonlyArray<Row<'image'>>
): Array<{ src: string | null; altText: string | null }> =>
  images.slice(0, 1).map(({ src, altText }) => ({ src, altText }));
