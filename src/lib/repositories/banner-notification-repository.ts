/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type {
  BannerNotificationRecord,
  BannerNotificationSearchRecord,
  UpsertBannerNotificationData,
} from '@/lib/types/domain/banner-notification';

import { containsText, isPresent } from './_internal/filter-kit';
import { givenFields } from './_internal/given-fields';
import { runQuery } from './_internal/map-mongo-error';
import { projectionOf, toPartialRow, toRow, type Row } from './_internal/stored-rows';

import type { AssertExact } from './_internal/drift';

// Compile-time drift guard: fails `pnpm run typecheck` if the hand-written
// domain record diverges from the stored row.
type _BannerNotificationDrift = AssertExact<BannerNotificationRecord, Row<'bannerNotification'>>;
const _bannerNotificationDrift: _BannerNotificationDrift = true;

const SEARCH_FIELDS = [
  'id',
  'content',
  'textColor',
  'backgroundColor',
  'slotNumber',
  'createdAt',
] as const;

const hasContent = isPresent('content');

/** The banners a search finds: those containing the text, or all with content. */
const matching = (query: string): object => (query ? { content: containsText(query) } : hasContent);

/** The fields an upsert may write; the slot is its key and nothing else is the caller's. */
const writtenFields = ({
  content,
  textColor,
  backgroundColor,
  displayFrom,
  displayUntil,
  repostedFromId,
  addedById,
}: UpsertBannerNotificationData): Record<string, unknown> =>
  givenFields({
    content,
    textColor,
    backgroundColor,
    displayFrom,
    displayUntil,
    repostedFromId,
    addedById,
  });

/**
 * Data access for the homepage banner's slots. Returns hand-written domain
 * types; failures surface as a `DataError`. Business logic (sanitization,
 * caching, ServiceResponse wrapping) stays in the service.
 */
export class BannerNotificationRepository {
  /**
   * Find all banner notifications ordered by slot number ascending.
   * Used by both the public carousel and the admin management view.
   */
  static async findAllOrderedBySlot(): Promise<BannerNotificationRecord[]> {
    return runQuery(async () => {
      const stored = await dataModel('bannerNotification').find().sort({ slotNumber: 1 }).lean();
      return stored.map((banner) => toRow('bannerNotification', banner));
    });
  }

  /** Count banner slots that have content (used by the admin dashboard). */
  static async countActive(): Promise<number> {
    return runQuery(async () => dataModel('bannerNotification').countDocuments(hasContent));
  }

  /**
   * Search past notifications for the repost combobox.
   * When `query` is provided, performs a case-insensitive `contains` match;
   * otherwise returns all notifications that have non-null content.
   */
  static async searchByContent(
    query: string,
    take: number
  ): Promise<BannerNotificationSearchRecord[]> {
    // MongoDB reads a limit of 0 as no limit.
    if (take === 0) return [];
    return runQuery(async () => {
      const stored = await dataModel('bannerNotification')
        .find(matching(query), projectionOf(SEARCH_FIELDS))
        .sort({ createdAt: -1 })
        .limit(take)
        .lean();
      return stored.map((banner) => toPartialRow('bannerNotification', banner, SEARCH_FIELDS));
    });
  }

  /**
   * Upsert a notification for a given banner slot, keyed by `slotNumber`.
   */
  static async upsertBySlot(
    slotNumber: number,
    data: UpsertBannerNotificationData
  ): Promise<BannerNotificationRecord> {
    return runQuery(async () =>
      toRow(
        'bannerNotification',
        await dataModel('bannerNotification')
          .findOneAndUpdate(
            { slotNumber },
            { $set: writtenFields(data) },
            { upsert: true, returnDocument: 'after' }
          )
          .orFail()
          .lean()
      )
    );
  }

  /**
   * Delete the notification occupying a given banner slot; `NOT_FOUND` when
   * the slot is empty.
   */
  static async deleteBySlot(slotNumber: number): Promise<BannerNotificationRecord> {
    return runQuery(async () =>
      toRow(
        'bannerNotification',
        await dataModel('bannerNotification').findOneAndDelete({ slotNumber }).orFail().lean()
      )
    );
  }
}
