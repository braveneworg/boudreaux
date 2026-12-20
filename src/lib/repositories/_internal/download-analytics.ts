/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { DigitalFormatType } from '@/lib/constants/digital-formats';
import { dataModel } from '@/lib/mongoose';

import { runQuery } from './map-mongo-error';
import { storedIdOf } from './stored-ids';

/** The date bounds an analytics read may be limited to, each inclusive. */
export interface DownloadDateRange {
  startDate?: Date;
  endDate?: Date;
}

/** One format's successful downloads. */
export interface FormatDownloads {
  formatType: DigitalFormatType;
  count: number;
}

/** The `downloadedAt` clause of `range`, or none when it sets no bound. */
const within = ({ startDate, endDate }: DownloadDateRange = {}): object =>
  startDate || endDate
    ? {
        downloadedAt: {
          ...(startDate && { $gte: startDate }),
          ...(endDate && { $lte: endDate }),
        },
      }
    : {};

/** A release's successful downloads per format, within `range`. */
export const formatDownloadsOf = (
  releaseId: string,
  range?: DownloadDateRange
): Promise<FormatDownloads[]> =>
  runQuery(async () => {
    const groups = await dataModel('downloadEvent').aggregate<{ _id: string; count: number }>([
      // A pipeline is not cast by the schema, so the id goes in as stored.
      {
        $match: { releaseId: storedIdOf('releaseId', releaseId), success: true, ...within(range) },
      },
      { $group: { _id: '$formatType', count: { $sum: 1 } } },
    ]);
    return groups.map(({ _id, count }) => ({
      // Safe: an event's formatType is only ever written from a DigitalFormatType.
      formatType: _id as DigitalFormatType,
      count,
    }));
  });

/** How many successful downloads a user has made, within `range`. */
export const userDownloadCountOf = (userId: string, range?: DownloadDateRange): Promise<number> =>
  runQuery(() =>
    dataModel('downloadEvent')
      .countDocuments({ userId, success: true, ...within(range) })
      .exec()
  );

/** How many distinct users made a successful download of a release, within `range`. */
export const releaseUserCountOf = (releaseId: string, range?: DownloadDateRange): Promise<number> =>
  runQuery(async () => {
    const users: unknown[] = await dataModel('downloadEvent').distinct('userId', {
      releaseId,
      success: true,
      // Leaves out a download with no user, stored as null or not at all.
      userId: { $ne: null },
      ...within(range),
    });
    return users.length;
  });

/** How many successful downloads a release has had, within `range`. */
export const releaseDownloadCountOf = (
  releaseId: string,
  range?: DownloadDateRange
): Promise<number> =>
  runQuery(() =>
    dataModel('downloadEvent')
      .countDocuments({ releaseId, success: true, ...within(range) })
      .exec()
  );
