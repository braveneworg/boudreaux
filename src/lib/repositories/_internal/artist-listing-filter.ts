/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Who the public artist reads find, as Mongo filters on the artist. A
 * condition on a related record (a credit on a listed release, a video
 * credit on a live video, a release or video title) is read first as the
 * ids of the artists that meet it, two queries a condition, and the artist
 * filter matches those ids (ADR-0036). The ids stay few: the label's own
 * catalogue.
 */

import { dataModel } from '@/lib/mongoose';
import { tokenizeSearchQuery } from '@/lib/utils/tokenize-search-query';

import { nameFieldFilters } from './artist-admin-reads';
import { containsText } from './filter-kit';
import { playableFormatFilter } from './playable-formats';
import { publicVideoFilter } from './video-filter';
import { listedRelease, publicArtist } from './visibility';

/** The ids `ids` hold, as text. */
const asIds = (ids: unknown[]): string[] => ids.map(String);

/** The artists credited on a release `releaseFilter` matches. */
const creditedOn = async (releaseFilter: object): Promise<string[]> => {
  const releaseIds = await dataModel('release').distinct('_id', releaseFilter);
  return asIds(
    await dataModel('artistRelease').distinct('artistId', { releaseId: { $in: releaseIds } })
  );
};

/**
 * The artists credited on a playable listed release: a listed release
 * whose playable format holds at least one track, since a pick on the home
 * search starts playback at once.
 */
const creditedOnPlayable = async (): Promise<string[]> => {
  const listedIds = await dataModel('release').distinct('_id', listedRelease.filter);
  const formats = await dataModel('releaseDigitalFormat')
    .find({ releaseId: { $in: listedIds }, ...playableFormatFilter }, { _id: 1, releaseId: 1 })
    .lean();
  const withTracks = new Set(
    asIds(
      await dataModel('releaseDigitalFormatFile').distinct('formatId', {
        formatId: { $in: formats.map(({ _id }) => _id) },
      })
    )
  );
  const playableIds = formats
    .filter(({ _id }) => withTracks.has(String(_id)))
    .map(({ releaseId }) => releaseId);
  return asIds(
    await dataModel('artistRelease').distinct('artistId', { releaseId: { $in: playableIds } })
  );
};

/** The artists credited on a video live at `now` that `videoFilter` matches. */
const creditedOnLiveVideo = async (now: Date, videoFilter: object = {}): Promise<string[]> => {
  const videoIds = await dataModel('video').distinct('_id', {
    ...publicVideoFilter(now),
    ...videoFilter,
  });
  return asIds(await dataModel('videoArtist').distinct('artistId', { videoId: { $in: videoIds } }));
};

/**
 * The clauses one search token may match on a public artist: the name
 * fields, aka names, genres, the title of a listed release it is credited
 * on, and, when `videosLiveAt` is given, the title of a live video it is
 * credited on.
 */
const tokenClauses = async (token: string, videosLiveAt?: Date): Promise<object[]> => [
  ...nameFieldFilters(token),
  { akaNames: containsText(token) },
  { genres: containsText(token) },
  { _id: { $in: await creditedOn({ title: containsText(token), ...listedRelease.filter }) } },
  ...(videosLiveAt
    ? [{ _id: { $in: await creditedOnLiveVideo(videosLiveAt, { title: containsText(token) }) } }]
    : []),
];

/**
 * A public artist among `candidates`, every word of `search` matching one
 * of its fields (different words may match different fields).
 */
const publicArtistFilter = async (
  candidates: string[],
  search: string | undefined,
  videosLiveAt?: Date
): Promise<object> => {
  const tokens = await Promise.all(
    tokenizeSearchQuery(search ?? '').map(async (token) => ({
      $or: await tokenClauses(token, videosLiveAt),
    }))
  );
  return {
    ...publicArtist.filter,
    _id: { $in: candidates },
    ...(tokens.length > 0 && { $and: tokens }),
  };
};

/**
 * A **listed artist** (the artists index, ADR-0022): a public artist with a
 * direct credit on a listed release or a video credit on a video live at
 * `now`, found by its fields, a listed release title or a live video title.
 */
export const listedArtistFilter = async (search: string | undefined, now: Date): Promise<object> =>
  publicArtistFilter(
    [...(await creditedOn(listedRelease.filter)), ...(await creditedOnLiveVideo(now))],
    search,
    now
  );

/**
 * The playlist "By artist" search: a public artist with a direct credit on
 * a listed release (a band credit alone never qualifies, ADR-0007), found
 * by its fields or a listed release title. Its matches expand into release
 * tracks, so an artist with only videos has nothing to offer it.
 */
export const releaseCreditedFilter = async (search: string | undefined): Promise<object> =>
  publicArtistFilter(await creditedOn(listedRelease.filter), search);

/**
 * A **home search match**: like {@link listedArtistFilter}, but the release
 * credit must be on a playable listed release. A title match on a listed
 * release that cannot be played still finds an artist that qualifies some
 * other way.
 */
export const homeSearchFilter = async (search: string | undefined, now: Date): Promise<object> =>
  publicArtistFilter(
    [...(await creditedOnPlayable()), ...(await creditedOnLiveVideo(now))],
    search,
    now
  );
