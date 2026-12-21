/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type { TourScalars, TourWithRelations } from '@/lib/types/tours';
import { OBJECT_ID_REGEX } from '@/lib/utils/validation/object-id';

import { deleteRecord } from '../_internal/delete-records';
import { givenFields } from '../_internal/given-fields';
import { runQuery } from '../_internal/map-mongo-error';
import { toRow } from '../_internal/stored-rows';
import { readHiddenTours, tourListFilter, type HiddenTours } from '../_internal/tour-filter';
import { withTourRelations } from '../_internal/tour-graph';

export interface TourQueryParams {
  search?: string;
  page?: number;
  limit?: number;
  /** Offset for skip/take pagination (takes precedence over page/limit). */
  skip?: number;
  /** Page size for skip/take pagination (takes precedence over page/limit). */
  take?: number;
}

export interface TourCreateData {
  title: string;
  subtitle?: string | null;
  subtitle2?: string | null;
  description?: string | null;
  notes?: string | null;
  createdBy?: string | null;
}

export interface TourUpdateData {
  title?: string;
  subtitle?: string | null;
  subtitle2?: string | null;
  description?: string | null;
  notes?: string | null;
}

/** The full tour payload; its source of truth is `@/lib/types/tours`. */
export type { TourWithRelations };

type Paging = Pick<TourQueryParams, 'skip' | 'take'>;

/** The skip and take a query asks for, preferred over its page and limit; a page needs both. */
const pagingOf = ({ skip, take, page, limit }: TourQueryParams): Paging => {
  if (skip !== undefined || take !== undefined) return { skip, take };
  if (page === undefined || limit === undefined) return {};
  return { skip: (page - 1) * limit, take: limit };
};

/** The tours of `filter`, newest first, one page of them when asked. */
const listTours = async (
  filter: object,
  { skip, take }: Paging,
  hidden?: HiddenTours
): Promise<TourWithRelations[]> => {
  if (take === 0) return [];
  const tours = dataModel('tour').find(filter).sort({ createdAt: -1, _id: -1 });
  if (skip !== undefined) tours.skip(skip);
  if (take !== undefined) tours.limit(take);
  return withTourRelations(await tours.lean(), hidden);
};

/** One stored tour with its relations, or null for none. */
const withRelationsOf = async (
  stored: unknown,
  hidden?: HiddenTours
): Promise<TourWithRelations | null> => {
  if (!stored) return null;
  const [tour] = await withTourRelations([stored], hidden);
  return tour;
};

/**
 * Data access for tours. Returns hand-written domain types; failures surface
 * as a `DataError`.
 */
export class TourRepository {
  /**
   * Find tours, newest first, with their dates (venues and headliners) and
   * images, with optional search and pagination. Unfiltered: for admin
   * reads. The public reads {@link findAllPublic}.
   *
   * Pagination accepts either `skip`/`take` (preferred, drives infinite
   * scroll) or legacy `page`/`limit`.
   */
  static async findAll(params: TourQueryParams = {}): Promise<TourWithRelations[]> {
    return runQuery(async () => listTours(await tourListFilter(params.search), pagingOf(params)));
  }

  /**
   * Find a page of tours for the public: only tours, dates and headliners the
   * public may see (ADR-0015). Filtered in the database, so a hidden tour
   * never shortens a page. Pagination is skip/take.
   */
  static async findAllPublic(
    params: Pick<TourQueryParams, 'search' | 'skip' | 'take'> = {}
  ): Promise<TourWithRelations[]> {
    return runQuery(async () => {
      const hidden = await readHiddenTours();
      return listTours(await tourListFilter(params.search, hidden), params, hidden);
    });
  }

  /**
   * Find a single tour by id for the public. Reads as absent when every date
   * of the tour is hidden.
   */
  static async findPublicById(id: string): Promise<TourWithRelations | null> {
    if (!OBJECT_ID_REGEX.test(id)) return null;
    return runQuery(async () => {
      const hidden = await readHiddenTours();
      if (hidden.tourIds.includes(id.toLowerCase())) return null;
      return withRelationsOf(await dataModel('tour').findById(id).lean(), hidden);
    });
  }

  /** Find a single tour by id with all relations. Unfiltered: for admin reads. */
  static async findById(id: string): Promise<TourWithRelations | null> {
    if (!OBJECT_ID_REGEX.test(id)) return null;
    return runQuery(async () => withRelationsOf(await dataModel('tour').findById(id).lean()));
  }

  /** Create a tour without dates; `TourDateRepository` adds those. */
  static async create(data: TourCreateData): Promise<TourScalars> {
    return runQuery(async () => toRow('tour', (await dataModel('tour').create(data)).toObject()));
  }

  /**
   * Update the fields given, stamping the admin, and answer the tour whole;
   * NOT_FOUND when no tour has the id. `TourDateRepository` changes its dates.
   */
  static async update(
    id: string,
    data: TourUpdateData,
    userId: string
  ): Promise<TourWithRelations> {
    return runQuery(async () => {
      const stored = await dataModel('tour')
        .findOneAndUpdate(
          { _id: id },
          { $set: givenFields({ ...data, updatedBy: userId }) },
          { returnDocument: 'after' }
        )
        .orFail()
        .lean();
      const [tour] = await withTourRelations([stored]);
      return tour;
    });
  }

  /**
   * Delete a tour with its dates, their headliners and images, and its own
   * images, in one transaction; NOT_FOUND when no tour has the id.
   */
  static async delete(id: string): Promise<TourScalars> {
    return toRow('tour', await deleteRecord('tour', id));
  }

  /** Count the tours {@link findAll} finds, whatever the page. */
  static async count(params: Pick<TourQueryParams, 'search'> = {}): Promise<number> {
    return runQuery(async () =>
      dataModel('tour').countDocuments(await tourListFilter(params.search))
    );
  }
}
