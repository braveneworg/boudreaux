/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import { DataError } from '@/lib/types/domain/errors';

import { runQuery } from './_internal/map-mongo-error';
import { toRow, type Row } from './_internal/stored-rows';

/** One setting: its key, its value as text, and when it was last written. */
export type SiteSetting = Row<'siteSettings'>;

/**
 * Data access for the site's key/value settings. Methods return the stored
 * setting; parsing, validation, and ServiceResponse wrapping stay in the
 * calling service.
 */
export class SiteSettingsRepository {
  /**
   * Find a single setting by its unique `key`, or null when absent.
   */
  static async findByKey(key: string): Promise<SiteSetting | null> {
    return runQuery(async () => {
      const stored = await dataModel('siteSettings').findOne({ key }).lean();
      return stored && toRow('siteSettings', stored);
    });
  }

  /**
   * Upsert a setting's `value` keyed by its unique `key`.
   */
  static async upsertByKey(key: string, value: string): Promise<SiteSetting> {
    return runQuery(async () =>
      toRow(
        'siteSettings',
        await dataModel('siteSettings')
          .findOneAndUpdate({ key }, { $set: { value } }, { upsert: true, returnDocument: 'after' })
          .orFail()
          .lean()
      )
    );
  }

  /**
   * Claim `value` for `key`, once: `true` for the one caller that moves the
   * setting to `value`, `false` for every caller that finds it already there.
   * It is how a job that must run once per day is claimed across instances:
   * the value is the day.
   *
   * A key that holds another value is moved with a conditional write. A key
   * nobody has written is created, and the unique index on `key` refuses all
   * but one of the callers that race to create it.
   */
  static async claimValue(key: string, value: string): Promise<boolean> {
    const { matchedCount } = await runQuery(async () =>
      dataModel('siteSettings').updateOne({ key, value: { $ne: value } }, { $set: { value } })
    );
    if (matchedCount > 0) {
      return true;
    }

    try {
      await runQuery(() => dataModel('siteSettings').create({ key, value }));
      return true;
    } catch (error) {
      if (error instanceof DataError && error.code === 'DUPLICATE') {
        return false;
      }
      throw error;
    }
  }
}
