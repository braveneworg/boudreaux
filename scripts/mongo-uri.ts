/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

export interface MongoConnectionInfo {
  uri: string;
  database: string;
}

/**
 * Parse MongoDB connection string to extract database name and connection URI
 */
export const parseMongoUri = (uri: string): MongoConnectionInfo => {
  try {
    // MongoDB URI format: mongodb[+srv]://username:password@host[:port]/database[?options]
    const url = new URL(uri);

    // Extract database name from pathname (remove leading /)
    let database = url.pathname.slice(1);

    // If there are query parameters, remove them from database name
    const queryIndex = database.indexOf('?');
    if (queryIndex !== -1) {
      database = database.substring(0, queryIndex);
    }

    if (!database) {
      throw new Error('Database name not found in connection string');
    }

    return {
      uri,
      database,
    };
  } catch (error) {
    throw new Error(
      `Failed to parse MongoDB URI: ${error instanceof Error ? error.message : 'Unknown error'}`,
      { cause: error }
    );
  }
};
