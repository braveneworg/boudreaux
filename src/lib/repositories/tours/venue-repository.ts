/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type { VenueScalars } from '@/lib/types/tours';

import { deleteRecord } from '../_internal/delete-records';
import { containsText, equalsText } from '../_internal/filter-kit';
import { givenFields } from '../_internal/given-fields';
import { repository } from '../_internal/repository';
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
 * Data access for venues. Returns hand-written domain types. Declared
 * through `repository()` (ADR-0037), so every method's failure leaves as a
 * `DataError`.
 */
export const VenueRepository = repository({
  /**
   * Find venues by name, with optional search, city and pagination. A page
   * needs both `page` and `limit`; either alone is ignored.
   */
  findAll: async (params: VenueQueryParams = {}): Promise<VenueScalars[]> => {
    const { page, limit } = params;
    const venues = dataModel('venue').find(listFilter(params)).sort({ name: 1, _id: 1 });
    if (page !== undefined && limit !== undefined) venues.skip((page - 1) * limit).limit(limit);
    return toVenues(await venues.lean());
  },

  /**
   * Find the most recently created venues, ordered by createdAt descending.
   * Used as the default list before the user types a search term.
   * Sorted by that field alone, so the sort stays on its index.
   */
  findRecent: async (limit = 5): Promise<VenueScalars[]> =>
    toVenues(await dataModel('venue').find({}).sort({ createdAt: -1 }).limit(limit).lean()),

  /** Find a single venue by id, or null. */
  findById: async (id: string): Promise<VenueScalars | null> => {
    const stored = await dataModel('venue').findById(id).lean();
    return stored && toRow('venue', stored);
  },

  /**
   * Find a venue by its whole name, whatever the case: at most one, the first
   * stored of those with the name. Used for duplicate checking.
   */
  findByName: async (name: string): Promise<VenueScalars[]> =>
    toVenues(
      await dataModel('venue')
        .find({ name: equalsText(name) })
        .sort({ _id: 1 })
        .limit(1)
        .lean()
    ),

  /** Create a venue. */
  create: async (data: VenueCreateData): Promise<VenueScalars> =>
    toRow('venue', (await dataModel('venue').create(data)).toObject()),

  /** Update the fields given, stamping the admin; NOT_FOUND when no venue has the id. */
  update: async (id: string, data: VenueUpdateData, userId: string): Promise<VenueScalars> =>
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
    ),

  /**
   * Delete a venue. Throws a `VALIDATION` `DataError`, and changes nothing,
   * while any tour date names it.
   */
  delete: async (id: string): Promise<VenueScalars> =>
    toRow('venue', await deleteRecord('venue', id)),

  /** Count the venues `findAll` finds, whatever the page. */
  count: async (params: VenueQueryParams = {}): Promise<number> =>
    dataModel('venue').countDocuments(listFilter(params)),
});
