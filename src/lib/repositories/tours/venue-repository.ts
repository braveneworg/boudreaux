/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type { VenueScalars } from '@/lib/types/tours';

import { deleteRecord } from '../_internal/delete-records';
import { containsText, equalsText } from '../_internal/filter-kit';
import { givenFields } from '../_internal/given-fields';
import { runQuery } from '../_internal/map-mongo-error';
import { toRow, type Row } from '../_internal/stored-rows';

import type { AssertExact } from '../_internal/drift';

export interface VenueQueryParams {
  search?: string;
  city?: string;
  page?: number;
  limit?: number;
}

export interface VenueCreateData {
  name: string;
  address?: string | null;
  city: string;
  state?: string | null;
  country?: string | null;
  postalCode?: string | null;
  capacity?: number | null;
  notes?: string | null;
  createdBy?: string | null;
}

export interface VenueUpdateData {
  name?: string;
  address?: string | null;
  city?: string;
  state?: string | null;
  country?: string | null;
  postalCode?: string | null;
  capacity?: number | null;
  notes?: string | null;
  timeZone?: string | null;
}

// Compile-time drift guard: fail `pnpm run typecheck` if the hand-written
// `VenueScalars` diverges from the stored row.
type _VenueDrift = AssertExact<VenueScalars, Row<'venue'>>;
const _venueDrift: _VenueDrift = true;

/** The filter `findAll` and `count` share: text in the name, address or city, and a whole city. */
const listFilter = ({ search, city }: VenueQueryParams): object => ({
  ...(search && {
    $or: [
      { name: containsText(search) },
      { address: containsText(search) },
      { city: containsText(search) },
    ],
  }),
  ...(city && { city: equalsText(city) }),
});

const toVenues = (stored: readonly unknown[]): VenueScalars[] =>
  stored.map((venue) => toRow('venue', venue));

/**
 * Data access for venues. Returns hand-written domain types; failures
 * surface as a `DataError`.
 */
export class VenueRepository {
  /**
   * Find venues by name, with optional search, city and pagination. A page
   * needs both `page` and `limit`; either alone is ignored.
   */
  static async findAll(params: VenueQueryParams = {}): Promise<VenueScalars[]> {
    const { page, limit } = params;
    return runQuery(async () => {
      const venues = dataModel('venue').find(listFilter(params)).sort({ name: 1, _id: 1 });
      if (page !== undefined && limit !== undefined) venues.skip((page - 1) * limit).limit(limit);
      return toVenues(await venues.lean());
    });
  }

  /**
   * Find the most recently created venues, ordered by createdAt descending.
   * Used as the default list before the user types a search term.
   * Sorted by that field alone, so the sort stays on its index.
   */
  static async findRecent(limit = 5): Promise<VenueScalars[]> {
    return runQuery(async () =>
      toVenues(await dataModel('venue').find({}).sort({ createdAt: -1 }).limit(limit).lean())
    );
  }

  /** Find a single venue by id, or null. */
  static async findById(id: string): Promise<VenueScalars | null> {
    return runQuery(async () => {
      const stored = await dataModel('venue').findById(id).lean();
      return stored && toRow('venue', stored);
    });
  }

  /**
   * Find a venue by its whole name, whatever the case: at most one, the first
   * stored of those with the name. Used for duplicate checking.
   */
  static async findByName(name: string): Promise<VenueScalars[]> {
    return runQuery(async () =>
      toVenues(
        await dataModel('venue')
          .find({ name: equalsText(name) })
          .sort({ _id: 1 })
          .limit(1)
          .lean()
      )
    );
  }

  /** Create a venue. */
  static async create(data: VenueCreateData): Promise<VenueScalars> {
    return runQuery(async () => toRow('venue', (await dataModel('venue').create(data)).toObject()));
  }

  /** Update the fields given, stamping the admin; NOT_FOUND when no venue has the id. */
  static async update(id: string, data: VenueUpdateData, userId: string): Promise<VenueScalars> {
    return runQuery(async () =>
      toRow(
        'venue',
        await dataModel('venue')
          .findOneAndUpdate(
            { _id: id },
            { $set: givenFields({ ...data, updatedBy: userId }) },
            { returnDocument: 'after' }
          )
          .orFail()
          .lean()
      )
    );
  }

  /**
   * Delete a venue. Throws a `VALIDATION` `DataError`, and changes nothing,
   * while any tour date names it.
   */
  static async delete(id: string): Promise<VenueScalars> {
    return toRow('venue', await deleteRecord('venue', id));
  }

  /** Count the venues `findAll` finds, whatever the page. */
  static async count(params: VenueQueryParams = {}): Promise<number> {
    return runQuery(async () => dataModel('venue').countDocuments(listFilter(params)));
  }
}
