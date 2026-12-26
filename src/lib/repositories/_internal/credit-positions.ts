/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { toPartialRow } from '@fakefour/data-models';

import { dataModel } from '@/lib/mongoose';

import { creditSort } from './credit-order';

import type { ClientSession } from 'mongoose';

/**
 * Renumber a release's credits 0..n-1 in credit order, after one was removed
 * (a hard-deleted artist's). Writes only the credits whose position moves,
 * one after another: a MongoDB transaction takes no parallel operations.
 */
export const renumberCredits = async (releaseId: string, session: ClientSession): Promise<void> => {
  const fields = ['id', 'position'] as const;
  const credits = await dataModel('artistRelease')
    .find({ releaseId }, { _id: 1, position: 1 })
    .sort(creditSort)
    .session(session)
    .lean();
  for (const [position, credit] of credits.entries()) {
    const { id, position: stored } = toPartialRow('artistRelease', credit, fields);
    if (stored !== position) {
      await dataModel('artistRelease')
        .updateOne({ _id: id }, { $set: { position } })
        .session(session);
    }
  }
};
