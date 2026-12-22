/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The video listings, searches and counts, as the video repository exposes
 * them. A public read takes only the videos public at that moment; the
 * admin's may name any state.
 */

import { dataModel } from '@/lib/mongoose';
import type { Video, VideoCountFilters, VideoListFilters } from '@/lib/types/domain/video';

import { containsText } from './filter-kit';
import { runQuery } from './map-mongo-error';
import { projectionOf, toPartialRow, toRow } from './stored-rows';
import { liveVideoFilter, publicVideoFilter, videoFilter } from './video-filter';
import { publicArtist } from './visibility';

const SUMMARY_FIELDS = ['id', 'title', 'artist', 'durationSeconds', 'posterUrl', 's3Key'] as const;

/**
 * The lean row the playlist's lookup and search read: only what the playlist
 * service needs to resolve an item or list a match. `s3Key` is
 * server-internal input for stream-URL signing — payload mappers never
 * expose it to clients.
 */
export type VideoSummary = Pick<Video, (typeof SUMMARY_FIELDS)[number]>;

const toSummary = (stored: unknown): VideoSummary => toPartialRow('video', stored, SUMMARY_FIELDS);

/** Text in the title or the artist shown: what a public search matches. */
const titleOrArtist = (search: string): Array<Record<string, object>> => [
  { title: containsText(search) },
  { artist: containsText(search) },
];

/**
 * The videos the public artist with this slug holds a credit on, primary or
 * featured; none for a hidden artist's slug. The video's own `artist` text
 * is display copy and never matched.
 */
const creditedTo = async (slug: string): Promise<{ _id: { $in: unknown[] } }> => {
  const artistIds = await dataModel('artist').distinct('_id', { slug, ...publicArtist.filter });
  const videoIds = await dataModel('videoArtist').distinct('videoId', {
    artistId: { $in: artistIds },
  });
  return { _id: { $in: videoIds } };
};

/**
 * The publish clause of an admin listing: `visibleAt` takes the videos live
 * at that moment, else `published` narrows to published or draft. There a
 * scheduled video counts as published, before it is live.
 */
const publishClause = ({ published, visibleAt }: VideoListFilters): object => {
  if (visibleAt) return liveVideoFilter(visibleAt);
  if (published === true) return videoFilter.published;
  if (published === false) return videoFilter.draft;
  return {};
};

/** The admin listing's filter: archived videos only when asked for, and then only those. */
const listFilter = async (filters: VideoListFilters): Promise<object> => {
  const { search, archived, artist } = filters;
  return {
    ...(archived ? videoFilter.archived : videoFilter.notArchived),
    ...publishClause(filters),
    ...(search && { $or: [...titleOrArtist(search), { description: containsText(search) }] }),
    ...(artist && (await creditedTo(artist))),
  };
};

/** The public `/videos` listing's filter, which its rows and its count share. */
const publishedFilter = async ({
  search,
  artist,
}: Pick<VideoListFilters, 'search' | 'artist'>): Promise<object> => ({
  ...publicVideoFilter(new Date()),
  ...(search && { $or: titleOrArtist(search) }),
  ...(artist && (await creditedTo(artist))),
});

/** One page of the matched videos by release date: newest first, five from the start by default. */
const readPage = async (
  filter: object,
  { sort = 'desc', skip = 0, take = 5 }: Pick<VideoListFilters, 'sort' | 'skip' | 'take'>
): Promise<Video[]> => {
  // MongoDB reads a limit of 0 as no limit.
  if (take === 0) return [];
  const stored = await dataModel('video')
    .find(filter)
    .sort({ releasedOn: sort === 'asc' ? 1 : -1 })
    .skip(skip)
    .limit(take)
    .lean();
  return stored.map((video) => toRow('video', video));
};

export const videoListings = {
  /**
   * A page of the admin listing. Ordered by `releasedOn` (default desc).
   * Defaults: skip 0, take 5.
   */
  findMany: async (filters: VideoListFilters): Promise<Video[]> =>
    runQuery(async () => readPage(await listFilter(filters), filters)),

  /**
   * A page of the public `/videos` listing: published, visible now and not
   * archived. An optional `search` narrows by title/artist
   * (case-insensitive substring), and an optional `artist` slug to the
   * videos credited to that public artist. Ordered by `releasedOn` (default
   * desc). Defaults: skip 0, take 5.
   */
  findPublished: async (
    filters: Pick<VideoListFilters, 'sort' | 'skip' | 'take' | 'search' | 'artist'>
  ): Promise<Video[]> => runQuery(async () => readPage(await publishedFilter(filters), filters)),

  /** Count every video `findPublished` would page through for the same `search` and `artist`. */
  countPublished: async (filters: Pick<VideoListFilters, 'search' | 'artist'>): Promise<number> =>
    runQuery(async () => dataModel('video').countDocuments(await publishedFilter(filters))),

  /**
   * The public videos among these ids, as summaries. Used by the playlist
   * service to resolve playlist-item video references — unpublished,
   * archived, or future-scheduled videos resolve as missing.
   */
  findManyByIds: async (ids: string[]): Promise<VideoSummary[]> =>
    runQuery(async () => {
      const stored = await dataModel('video')
        .find({ ...publicVideoFilter(new Date()), _id: { $in: ids } }, projectionOf(SUMMARY_FIELDS))
        .lean();
      return stored.map(toSummary);
    }),

  /**
   * Search the public videos by title/artist (case-insensitive substring),
   * ordered by title asc. Used by the playlist media-search endpoint.
   */
  searchPublished: async (q: string, take: number): Promise<VideoSummary[]> =>
    runQuery(async () => {
      // MongoDB reads a limit of 0 as no limit.
      if (take === 0) return [];
      const stored = await dataModel('video')
        .find(await publishedFilter({ search: q }), projectionOf(SUMMARY_FIELDS))
        .sort({ title: 1 })
        .limit(take)
        .lean();
      return stored.map(toSummary);
    }),

  /**
   * Count videos matching an optional published filter (admin dashboard).
   * `published: true` counts only the videos live now — a scheduled video
   * counts toward the draft side (total − published) instead; `published:
   * false` counts drafts alone.
   */
  count: async ({ published }: VideoCountFilters = {}): Promise<number> =>
    runQuery(async () =>
      dataModel('video').countDocuments(
        publishClause(published ? { visibleAt: new Date() } : { published })
      )
    ),
};
