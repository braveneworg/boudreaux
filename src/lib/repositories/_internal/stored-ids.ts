/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Types } from 'mongoose';

import { DataError } from '@/lib/types/domain/errors';

/**
 * An id as it is stored, for an aggregate pipeline, which the schema does
 * not cast. A query's filter needs no such help.
 *
 * @param field - The field the id is matched on, named in the error.
 * @throws DataError VALIDATION when `text` is not a 24-digit hex id.
 */
export const storedIdOf = (field: string, text: string): Types.ObjectId => {
  if (!Types.ObjectId.isValid(text))
    throw new DataError('VALIDATION', `Malformed value at ${field}`);
  return new Types.ObjectId(text);
};
