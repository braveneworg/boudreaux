/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The relations a tour and a tour date are read with, by Mongoose: one query
 * per relation for every record at once. Headliners carry public scalars
 * only (#765) and no bio, whoever reads them.
 */

import { dataModel } from '@/lib/mongoose';
import type {
  TourDateHeadlinerScalars,
  TourDateScalars,
  TourDateWithRelations,
  TourScalars,
  TourWithRelations,
} from '@/lib/types/tours';

import { ARTIST_CREDIT_FIELDS } from './artist-public-fields';
import { groupBy } from './group-by';
import { projectionOf, toPartialRow, toRow, type Row } from './stored-rows';
import { publicArtist } from './visibility';

import type { AssertExact } from './drift';

// Compile-time drift guards: fail `pnpm run typecheck` if a hand-written
// scalar type diverges from its stored row. The venue's and the images' are
// in their repositories.
type _TourDrift = AssertExact<TourScalars, Row<'tour'>>;
type _TourDateDrift = AssertExact<TourDateScalars, Row<'tourDate'>>;
type _HeadlinerDrift = AssertExact<TourDateHeadlinerScalars, Row<'tourDateHeadliner'>>;
const _tourDrift: _TourDrift = true;
const _tourDateDrift: _TourDateDrift = true;
const _headlinerDrift: _HeadlinerDrift = true;

type HeadlinerWithArtist = TourDateWithRelations['headliners'][number];

/** The headliners of these dates in order; the artist is null for one that names none stored. */
const headlinersByDate = async (
  tourDateIds: string[]
): Promise<Map<string, HeadlinerWithArtist[]>> => {
  const headliners = (
    await dataModel('tourDateHeadliner')
      .find({ tourDateId: { $in: tourDateIds } })
      .sort({ sortOrder: 1, _id: 1 })
      .lean()
  ).map((headliner) => toRow('tourDateHeadliner', headliner));
  const artistIds = headliners.flatMap(({ artistId }) => artistId ?? []);
  const artists = await dataModel('artist')
    .find({ _id: { $in: artistIds } }, projectionOf(ARTIST_CREDIT_FIELDS))
    .lean();
  const artistById = new Map(
    artists.map((artist) => [
      String(artist._id),
      toPartialRow('artist', artist, ARTIST_CREDIT_FIELDS),
    ])
  );
  return groupBy(
    headliners.map((headliner) => ({
      ...headliner,
      artist: artistById.get(headliner.artistId ?? '') ?? null,
    })),
    ({ tourDateId }) => tourDateId
  );
};

/**
 * These dates, each with its venue and its headliners in order. A date whose
 * venue is not stored is left out, where Prisma failed the whole read.
 */
export const withVenueAndHeadliners = async (
  dates: readonly TourDateScalars[]
): Promise<TourDateWithRelations[]> => {
  const [venues, headliners] = await Promise.all([
    dataModel('venue')
      .find({ _id: { $in: dates.map(({ venueId }) => venueId) } })
      .lean(),
    headlinersByDate(dates.map(({ id }) => id)),
  ]);
  const venueById = new Map(venues.map((venue) => [String(venue._id), toRow('venue', venue)]));
  return dates.flatMap((date) => {
    const venue = venueById.get(date.venueId);
    return venue ? [{ ...date, venue, headliners: headliners.get(date.id) ?? [] }] : [];
  });
};

/** The dates of these tours by tour, soonest first. */
const datesByTour = async (tourIds: string[]): Promise<Map<string, TourDateWithRelations[]>> => {
  const dates = await dataModel('tourDate')
    .find({ tourId: { $in: tourIds } })
    .sort({ startDate: 1, _id: 1 })
    .lean();
  return groupBy(
    await withVenueAndHeadliners(dates.map((date) => toRow('tourDate', date))),
    ({ tourId }) => tourId
  );
};

/**
 * Stored tours, each with its images in display order and its dates soonest
 * first, whatever a headliner's state: for admin reads. The public reads
 * {@link withPublicTourRelations}.
 */
export const withTourRelations = async (
  stored: readonly unknown[]
): Promise<TourWithRelations[]> => {
  if (stored.length === 0) return [];
  const tours = stored.map((tour) => toRow('tour', tour));
  const tourIds = tours.map(({ id }) => id);
  const [images, dates] = await Promise.all([
    dataModel('tourImage')
      .find({ tourId: { $in: tourIds } })
      .sort({ displayOrder: 1, _id: 1 })
      .lean(),
    datesByTour(tourIds),
  ]);
  const imagesByTour = groupBy(
    images.map((image) => toRow('tourImage', image)),
    ({ tourId }) => tourId
  );
  return tours.map((tour) => ({
    ...tour,
    images: imagesByTour.get(tour.id) ?? [],
    tourDates: dates.get(tour.id) ?? [],
  }));
};

const isPublicHeadliner = ({ artist }: HeadlinerWithArtist): boolean =>
  artist !== null && publicArtist.matches(artist);

/** Whether a date names no artist, or at least one public one. */
const isVisibleDate = ({ headliners }: TourDateWithRelations): boolean =>
  headliners.every(({ artistId }) => artistId === null) || headliners.some(isPublicHeadliner);

/** What the public may see of a tour: none of it when every one of its dates is hidden. */
const toPublicTour = (tour: TourWithRelations): TourWithRelations[] => {
  const tourDates = tour.tourDates
    .filter(isVisibleDate)
    .map((date) => ({ ...date, headliners: date.headliners.filter(isPublicHeadliner) }));
  return tour.tourDates.length > 0 && tourDates.length === 0 ? [] : [{ ...tour, tourDates }];
};

/**
 * {@link withTourRelations} for the public (ADR-0015): only the dates it may
 * see, naming only public artists, and no tour whose dates are all hidden.
 * Decided on the rows read, so a date billed while the read runs is judged by
 * the bill it is shown with. `tour-filter` holds the same rule as a filter.
 */
export const withPublicTourRelations = async (
  stored: readonly unknown[]
): Promise<TourWithRelations[]> => (await withTourRelations(stored)).flatMap(toPublicTour);
