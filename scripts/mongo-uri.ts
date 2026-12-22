/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

export interface MongoConnectionInfo {
  uri: string;
  database: string;
}

/**
 * Parse MongoDB connection string to extract database name and connection URI.
 * Its errors never hold the URI: Node's own URL error keeps the whole input,
 * password included, so it is never thrown or kept as a cause.
 */
export const parseMongoUri = (uri: string): MongoConnectionInfo => {
  // MongoDB URI format: mongodb[+srv]://username:password@host[:port]/database[?options]
  if (!URL.canParse(uri)) {
    throw new Error('Failed to parse MongoDB URI: Invalid URL');
  }

  // Extract database name from pathname (remove leading /)
  const database = new URL(uri).pathname.slice(1);
  if (!database) {
    throw new Error('Failed to parse MongoDB URI: Database name not found in connection string');
  }

  return { uri, database };
};
