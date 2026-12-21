/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What of a tour the public may see (ADR-0015), and what a tour search
 * finds. A hidden artist's name never reaches a public tour payload, a show
 * that would name nobody else is not announced, and a public search cannot
 * confirm that a hidden artist exists. Proved by
 * `tours/public-tours.contract.spec.ts`.
 */

import { dataModel } from '@/lib/mongoose';

import { containsText, isPresent } from './filter-kit';
import { groupBy } from './group-by';
import { publicArtist } from './visibility';

const ID_ONLY = { _id: 1 } as const;

const idsOf = (stored: ReadonlyArray<{ _id: unknown }>): string[] =>
  stored.map(({ _id }) => String(_id));

/** The tour dates and tours the public may not see, by id. */
export interface HiddenTours {
  dateIds: string[];
  tourIds: string[];
}

/**
 * The dates that name artists, none of them public. A date naming no artist
 * is a show still to be announced, and stays visible; an artist that is not
 * stored counts as one the public may not see.
 */
const readHiddenDateIds = async (): Promise<string[]> => {
  const named = await dataModel('tourDateHeadliner')
    .find(isPresent('artistId'), { tourDateId: 1, artistId: 1 })
    .lean();
  const publicIds = new Set(
    idsOf(
      await dataModel('artist')
        .find({
          _id: { $in: named.flatMap(({ artistId }) => artistId ?? []) },
          ...publicArtist.filter,
        })
        .select(ID_ONLY)
        .lean()
    )
  );
  return [...groupBy(named, ({ tourDateId }) => String(tourDateId))].flatMap(([dateId, rows]) =>
    rows.some(({ artistId }) => publicIds.has(String(artistId))) ? [] : [dateId]
  );
};

/**
 * What the public may not see: the hidden dates, and the tours whose dates
 * are all hidden. A tour with no dates yet stays visible.
 */
export const readHiddenTours = async (): Promise<HiddenTours> => {
  const dateIds = await readHiddenDateIds();
  const hiddenDates = await dataModel('tourDate')
    .find({ _id: { $in: dateIds } }, { tourId: 1 })
    .lean();
  const affected = hiddenDates.map(({ tourId }) => tourId);
  const stillShown = await dataModel('tourDate')
    .find({ tourId: { $in: affected }, _id: { $nin: dateIds } }, { tourId: 1 })
    .lean();
  const shown = new Set(stillShown.map(({ tourId }) => String(tourId)));
  const tourIds = new Set(affected.map(String).filter((tourId) => !shown.has(tourId)));
  return { dateIds, tourIds: [...tourIds] };
};

/** The dates a search finds by their venue, or by a headliner's name. */
const matchingDateFilter = async (search: string, hidden?: HiddenTours): Promise<object> => {
  const text = containsText(search);
  const [venues, artists] = await Promise.all([
    dataModel('venue')
      .find({ $or: [{ name: text }, { city: text }, { state: text }] })
      .select(ID_ONLY)
      .lean(),
    dataModel('artist')
      .find({
        $or: [{ firstName: text }, { surname: text }, { displayName: text }],
        ...(hidden && publicArtist.filter),
      })
      .select(ID_ONLY)
      .lean(),
  ]);
  const headlined = await dataModel('tourDateHeadliner')
    .find({ artistId: { $in: idsOf(artists) } }, { tourDateId: 1 })
    .lean();
  return {
    $or: [
      { venueId: { $in: idsOf(venues) } },
      { _id: { $in: headlined.map(({ tourDateId }) => tourDateId) } },
    ],
    ...(hidden && { _id: { $nin: hidden.dateIds } }),
  };
};

/**
 * The tours a list or a count reads: every one, or those `search` finds in
 * a title, the description, a date's venue or a headliner's name. Given
 * `hidden`, only what the public may see is read, and only that is searched.
 */
export const tourListFilter = async (search?: string, hidden?: HiddenTours): Promise<object> => {
  const visible = hidden ? { _id: { $nin: hidden.tourIds } } : {};
  if (!search) return visible;
  const text = containsText(search);
  const dates = await dataModel('tourDate')
    .find(await matchingDateFilter(search, hidden), { tourId: 1 })
    .lean();
  return {
    ...visible,
    $or: [
      { title: text },
      { subtitle: text },
      { subtitle2: text },
      { description: text },
      { _id: { $in: dates.map(({ tourId }) => tourId) } },
    ],
  };
};
