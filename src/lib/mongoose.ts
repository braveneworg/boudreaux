/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { MODEL_DEFINITIONS, modelNameOf, type ModelKey } from '@fakefour/data-models';
import mongoose, {
  ConnectionStates,
  type Connection,
  type InferRawDocType,
  type Model,
} from 'mongoose';

import { loggers } from '@/lib/utils/logger';

/** A model's documents as Mongoose reads them through `lean()`, typed from its definition. */
export type DataDocument<K extends ModelKey> = InferRawDocType<
  (typeof MODEL_DEFINITIONS)[K]['definition']
>;

/**
 * Open `connection` to `url`, with no index or collection made on connect:
 * that is the index script's job (ADR-0036). The schemas say the same, and
 * refuse unknown fields and `__v` themselves. A failure is logged; the
 * operations waiting on the connection time out and fail as unavailable.
 */
const open = (connection: Connection, url: string): void => {
  connection.openUri(url, { autoIndex: false, autoCreate: false }).catch((error: unknown) => {
    loggers.database.error('Could not open the database connection', error);
  });
};

/**
 * A connection to the database at `url`, opening, with every model
 * registered on it; operations wait until it is open. The application's own
 * is {@link dataConnection}; contract specs make others.
 */
export const createDataConnection = (url: string): Connection => {
  const connection = mongoose.createConnection();
  for (const { name, schema } of Object.values(MODEL_DEFINITIONS)) {
    connection.model(name, schema);
  }
  open(connection, url);
  return connection;
};

const requireDatabaseUrl = (): string => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  return url;
};

// Safe: `globalThis` is an object that may carry this one optional property,
// which only this module sets.
const globalForMongoose = globalThis as unknown as { dataConnection?: Connection };

let applicationConnection = globalForMongoose.dataConnection;

/**
 * The application's connection, to `DATABASE_URL`: made on first use, not on
 * import, so a build never connects; opened again on the next use after a
 * failed open. Kept on `globalThis` in development so a reload reuses it.
 */
export const dataConnection = (): Connection => {
  if (!applicationConnection) {
    applicationConnection = createDataConnection(requireDatabaseUrl());
    if (process.env.NODE_ENV !== 'production')
      globalForMongoose.dataConnection = applicationConnection;
  } else if (applicationConnection.readyState === ConnectionStates.disconnected) {
    open(applicationConnection, requireDatabaseUrl());
  }
  return applicationConnection;
};

/** One model, by the name the application calls it, on the application's connection. */
export const dataModel = <K extends ModelKey>(key: K): Model<DataDocument<K>> =>
  dataConnection().model<DataDocument<K>>(modelNameOf(key));

/** Close the application's connection, if it was made; the next use makes another. */
export const closeDataConnection = async (): Promise<void> => {
  await applicationConnection?.close();
  applicationConnection = undefined;
  globalForMongoose.dataConnection = undefined;
};
