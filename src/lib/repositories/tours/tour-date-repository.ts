/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import { DataError } from '@/lib/types/domain/errors';
import type { TourDateScalars, TourDateWithTourAndRelations } from '@/lib/types/tours';
import { OBJECT_ID_REGEX } from '@/utils/validation/object-id';

import { deleteRecord } from '../_internal/delete-records';
import { givenFields } from '../_internal/given-fields';
import { repository } from '../_internal/repository';
import { requireStored } from '../_internal/require-stored';
import { toRow } from '../_internal/stored-rows';
import { withVenueAndHeadliners } from '../_internal/tour-graph';
import { runTransaction } from '../_internal/transaction';

import type { ClientSession } from 'mongoose';

export interface TourDateCreateData {
  tourId: string;
  startDate: Date;
  endDate?: Date | null;
  showStartTime: Date;
  showEndTime?: Date | null;
  doorsOpenAt?: Date | null;
  venueId: string;
  ticketsUrl?: string | null;
  ticketIconUrl?: string | null;
  ticketPrices?: string | null;
  notes?: string | null;
  headlinerIds: string[];
  timeZone?: string | null;
  utcOffset?: number | null;
}

export interface TourDateUpdateData {
  startDate?: Date | null;
  endDate?: Date | null;
  showStartTime?: Date | null;
  showEndTime?: Date | null;
  doorsOpenAt?: Date | null;
  venueId?: string;
  ticketsUrl?: string | null;
  ticketIconUrl?: string | null;
  ticketPrices?: string | null;
  notes?: string | null;
  headlinerIds?: string[];
  timeZone?: string | null;
  utcOffset?: number | null;
}

/**
 * Stored dates, each with its venue, its tour and its headliners in order,
 * whatever an artist's state: these reads feed the admin screens. The public
 * reads a tour's dates through `TourRepository`. A date whose tour is not
 * stored is left out, as one whose venue is not.
 */
const withRelations = async (
  stored: readonly unknown[]
): Promise<TourDateWithTourAndRelations[]> => {
  const dates = await withVenueAndHeadliners(stored.map((date) => toRow('tourDate', date)));
  const tours = await dataModel('tour')
    .find({ _id: { $in: dates.map(({ tourId }) => tourId) } })
    .lean();
  const tourById = new Map(tours.map((tour) => [String(tour._id), toRow('tour', tour)]));
  return dates.flatMap((date) => {
    const tour = tourById.get(date.tourId);
    return tour ? [{ ...date, tour }] : [];
  });
};

/** Dates that start now or later. */
const upcoming = (): object => ({ startDate: { $gte: new Date() } });

/**
 * The fields an update writes. An empty or null date, text or venue leaves
 * the field as it was; the time zone and offset are cleared by null. The
 * ticket icon is not updated.
 */
const updateOf = ({
  timeZone,
  utcOffset,
  headlinerIds: _headlinerIds,
  ticketIconUrl: _ticketIconUrl,
  ...rest
}: TourDateUpdateData): object => ({
  ...Object.fromEntries(Object.entries(rest).filter(([, value]) => Boolean(value))),
  ...givenFields({ timeZone, utcOffset }),
});

/** Bill these artists on a date, in the order given. */
const createHeadliners = async (
  tourDateId: string,
  artistIds: readonly string[],
  session: ClientSession
): Promise<void> => {
  if (artistIds.length === 0) return;
  await dataModel('tourDateHeadliner').insertMany(
    artistIds.map((artistId, sortOrder) => ({ tourDateId, artistId, sortOrder })),
    { session }
  );
};

/** One date with all relations, or null: for an id that is not one, too. */
const findDate = async (id: string): Promise<TourDateWithTourAndRelations | null> => {
  if (!OBJECT_ID_REGEX.test(id)) return null;
  const [date] = await withRelations(await dataModel('tourDate').find({ _id: id }).lean());
  return date ?? null;
};

/**
 * Data access for tour dates and their headliners. A headliner is no delete
 * rule's parent, so it is deleted directly, and never its artist. Declared
 * through `repository()` (ADR-0037), so every method's failure leaves as a
 * `DataError`.
 */
export const TourDateRepository = repository({
  /** Every date of a tour, soonest first; none for an id that is not one. */
  findByTourId: async (tourId: string): Promise<TourDateWithTourAndRelations[]> => {
    if (!OBJECT_ID_REGEX.test(tourId)) return [];
    return withRelations(
      await dataModel('tourDate').find({ tourId }).sort({ startDate: 1, _id: 1 }).lean()
    );
  },

  /** One date with all relations, or null. */
  findById: async (id: string): Promise<TourDateWithTourAndRelations | null> => findDate(id),

  /**
   * Create a date on a stored tour at a stored venue, billing its headliners
   * in the order given, in one transaction; NOT_FOUND when either is not
   * stored. Answers the date alone: refetch it for its relations.
   */
  create: async (data: TourDateCreateData): Promise<TourDateScalars> => {
    const { headlinerIds, ...fields } = data;
    return runTransaction(async (session) => {
      await requireStored('tour', [fields.tourId], session);
      await requireStored('venue', [fields.venueId], session);
      const [created] = await dataModel('tourDate').create([fields], { session });
      await createHeadliners(String(created._id), headlinerIds, session);
      return toRow('tourDate', created.toObject());
    });
  },

  /**
   * Update a date, and replace its whole bill when `headlinerIds` is given, in
   * one transaction: NOT_FOUND, with nothing written, when the date or its new
   * venue is not stored. A date whose tour or old venue is gone is updated,
   * but cannot be answered whole, and is NOT_FOUND too. See {@link updateOf}
   * for what null leaves alone.
   */
  update: async (id: string, data: TourDateUpdateData): Promise<TourDateWithTourAndRelations> => {
    const { headlinerIds, venueId } = data;
    await runTransaction(async (session) => {
      if (venueId) await requireStored('venue', [venueId], session);
      await dataModel('tourDate')
        .updateOne({ _id: id }, { $set: updateOf(data) })
        .session(session)
        .orFail();
      if (headlinerIds === undefined) return;
      await dataModel('tourDateHeadliner').deleteMany({ tourDateId: id }).session(session);
      await createHeadliners(id, headlinerIds, session);
    });
    const updated = await findDate(id);
    if (!updated) throw new DataError('NOT_FOUND', 'The tour date has no stored tour or venue');
    return updated;
  },

  /** Delete a date with its headliners and images, answering it; NOT_FOUND when none has the id. */
  delete: async (id: string): Promise<TourDateScalars> =>
    toRow('tourDate', await deleteRecord('tourDate', id)),

  /** Count the dates of a tour; 0 for an id that is not one. */
  countByTourId: async (tourId: string): Promise<number> => {
    if (!OBJECT_ID_REGEX.test(tourId)) return 0;
    return dataModel('tourDate').countDocuments({ tourId });
  },

  /** The upcoming dates of every tour, soonest first, at most `limit` when given. */
  findUpcoming: async (limit?: number): Promise<TourDateWithTourAndRelations[]> => {
    const dates = dataModel('tourDate').find(upcoming()).sort({ startDate: 1, _id: 1 });
    if (limit !== undefined) dates.limit(limit);
    return withRelations(await dates.lean());
  },

  /** Count the dates from now on (used by the admin dashboard). */
  countUpcoming: async (): Promise<number> => dataModel('tourDate').countDocuments(upcoming()),

  /** Set or clear a headliner's set time; NOT_FOUND when no headliner has the id. */
  updateHeadlinerSetTime: async (headlinerId: string, setTime: Date | null): Promise<void> => {
    await dataModel('tourDateHeadliner')
      .updateOne({ _id: headlinerId }, { $set: { setTime } })
      .orFail();
  },

  /** Set or clear the set time of an artist on a date, answering whether the date bills them. */
  updateHeadlinerSetTimeByTourDateAndArtist: async (
    tourDateId: string,
    artistId: string,
    setTime: Date | null
  ): Promise<boolean> => {
    const { matchedCount } = await dataModel('tourDateHeadliner').updateMany(
      { tourDateId, artistId },
      { $set: { setTime } }
    );
    return matchedCount > 0;
  },

  /** Take a headliner off a date; NOT_FOUND when no headliner has the id. */
  removeHeadliner: async (headlinerId: string): Promise<void> => {
    await dataModel('tourDateHeadliner').findOneAndDelete({ _id: headlinerId }).orFail().lean();
  },

  /** Take an artist off a date, answering whether the date billed them. */
  removeHeadlinerByTourDateAndArtist: async (
    tourDateId: string,
    artistId: string
  ): Promise<boolean> => {
    const { deletedCount } = await dataModel('tourDateHeadliner').deleteMany({
      tourDateId,
      artistId,
    });
    return deletedCount > 0;
  },

  /**
   * Order headliners as given, in one transaction; NOT_FOUND when one is not
   * stored. The date's id is not read: the headliners' own ids name the rows.
   */
  reorderHeadliners: async (_tourDateId: string, headlinerIds: string[]): Promise<void> => {
    await runTransaction(async (session) => {
      for (const [sortOrder, id] of headlinerIds.entries()) {
        await dataModel('tourDateHeadliner')
          .updateOne({ _id: id }, { $set: { sortOrder } })
          .session(session)
          .orFail();
      }
    });
  },
});
