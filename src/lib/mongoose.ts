/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { bindModels, boundModel, type DataDocument, type ModelKey } from '@fakefour/data-models';
import mongoose, { ConnectionStates, type Connection, type Model } from 'mongoose';

import { loggers } from '@/lib/utils/logger';
import { logSlowOperations } from '@/lib/utils/slow-operation-log';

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
  const connection = bindModels(mongoose.createConnection());
  open(connection, url);
  return connection;
};

const requireDatabaseUrl = (): string => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  return url;
};

// Safe: `globalThis` is an object that may carry these optional properties,
// which only this module sets.
const globalForMongoose = globalThis as unknown as {
  dataConnection?: Connection;
  logsSlowOperations?: boolean;
};

/** Start the slow-operation log, once for the process: this module may be loaded more than once. */
const logSlowOperationsOnce = (): void => {
  if (globalForMongoose.logsSlowOperations) return;
  globalForMongoose.logsSlowOperations = true;
  logSlowOperations();
};

let applicationConnection = globalForMongoose.dataConnection;

/**
 * The application's connection, to `DATABASE_URL`: made on first use, not on
 * import, so a build never connects; opened again on the next use after a
 * failed open. Kept on `globalThis` in development so a reload reuses it.
 */
export const dataConnection = (): Connection => {
  if (!applicationConnection) {
    logSlowOperationsOnce();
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
  boundModel(dataConnection(), key);

/** Close the application's connection, if it was made; the next use makes another. */
export const closeDataConnection = async (): Promise<void> => {
  await applicationConnection?.close();
  applicationConnection = undefined;
  globalForMongoose.dataConnection = undefined;
};
