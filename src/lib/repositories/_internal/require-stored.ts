/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dataModel } from '@/lib/mongoose';
import { DataError } from '@/lib/types/domain/errors';

import type { ClientSession } from 'mongoose';

/** The models a write names a record of, which Prisma's `connect` refused when it was not stored. */
type ConnectedModel = 'artist' | 'release' | 'releaseDigitalFormat' | 'tour' | 'venue';

/**
 * Fail with NOT_FOUND unless every id names a stored record of `model`.
 * Called inside the write's transaction, so a missing one rolls it back.
 */
export const requireStored = async (
  model: ConnectedModel,
  ids: readonly string[],
  session: ClientSession
): Promise<void> => {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return;
  const found = await dataModel(model)
    .countDocuments({ _id: { $in: unique } })
    .session(session);
  if (found !== unique.length) {
    throw new DataError('NOT_FOUND', `The write names a ${model} that is not stored`);
  }
};
