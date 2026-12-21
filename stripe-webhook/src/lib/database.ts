/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { bindModels, boundModel, type DataDocument, type ModelKey } from '@fakefour/data-models';
import mongoose, { type Connection, type Model } from 'mongoose';

import { getSecrets } from './secrets.js';

const CONNECTION_OPTIONS = {
  // Indexes and collections are the deploy's to make (ADR-0036).
  autoIndex: false,
  autoCreate: false,
  // The connection is awaited below, and the driver finds the server again on
  // its own. Mongoose would hold an operation back when a frozen container
  // thaws, until it has heard from the server.
  bufferCommands: false,
  // The driver waits 30 s, and the Lambda is cut off after 29 without answering.
  serverSelectionTimeoutMS: 10_000,
};

/** MongoDB's code for a value a unique index already holds. */
const DUPLICATE_KEY = 11000;

/** Reused across warm Lambda invocations. */
let opening: Promise<Connection> | null = null;

const open = async (): Promise<Connection> =>
  bindModels(mongoose.createConnection()).openUri(getSecrets().databaseUrl, CONNECTION_OPTIONS);

const connected = async (): Promise<Connection> => {
  opening ??= open();
  try {
    return await opening;
  } catch (error) {
    opening = null;
    throw error;
  }
};

/**
 * One model, by the name the application calls it, connected on first use.
 * Requires `initSecrets()` to have been called beforehand.
 *
 * @throws When the database cannot be reached. The event is then answered with
 * an error, so Stripe sends it again, and the next one opens a new connection.
 */
export const dataModel = async <K extends ModelKey>(key: K): Promise<Model<DataDocument<K>>> =>
  boundModel(await connected(), key);

/** Whether a write failed because a unique index already holds the value. */
export const isDuplicate = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === DUPLICATE_KEY;
