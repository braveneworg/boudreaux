/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { MODEL_DEFINITIONS, modelNameOf, type ModelKey } from './registry';

import type { Connection, InferRawDocType, Model } from 'mongoose';

/** A model's documents as Mongoose reads them through `lean()`, typed from its definition. */
export type DataDocument<K extends ModelKey> = InferRawDocType<
  (typeof MODEL_DEFINITIONS)[K]['definition']
>;

/** Register every model on `connection`, which the caller made and opens. */
export const bindModels = (connection: Connection): Connection => {
  for (const { name, schema } of Object.values(MODEL_DEFINITIONS)) {
    connection.model(name, schema);
  }
  return connection;
};

/** One model of a connection {@link bindModels} was given, by the name the application calls it. */
export const boundModel = <K extends ModelKey>(
  connection: Connection,
  key: K
): Model<DataDocument<K>> => connection.model<DataDocument<K>>(modelNameOf(key));
