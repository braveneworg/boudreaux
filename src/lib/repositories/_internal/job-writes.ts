/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dataModel } from '@/lib/mongoose';

import { runQuery } from './map-mongo-error';

/** The models that carry the fields of an async job. */
type JobModel = 'artist' | 'boardAttachment' | 'video';

/** The two writes an async job is made of. */
interface JobWrites<F extends object> {
  /** Write `fields` to the record; NOT_FOUND when there is no such record. */
  setOnRecord: (id: string, fields: F) => Promise<void>;
  /** One conditional write; true iff this caller's write matched the record. */
  setIfMatched: (filter: object, fields: F) => Promise<boolean>;
}

/**
 * The writes of an async job whose fields sit on a record of `model`: the
 * plain one that stores its status, progress or token, and the conditional
 * one that only one of several racing callers wins.
 */
export const jobWrites = <F extends object>(model: JobModel): JobWrites<F> => ({
  setOnRecord: async (id, fields) => {
    await runQuery(async () => {
      await dataModel(model).updateOne({ _id: id }, { $set: fields }).orFail();
    });
  },
  setIfMatched: async (filter, fields) =>
    runQuery(async () => {
      const { matchedCount } = await dataModel(model).updateOne(filter, { $set: fields });
      return matchedCount === 1;
    }),
});
