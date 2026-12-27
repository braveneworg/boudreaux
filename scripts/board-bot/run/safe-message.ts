/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/** Addresses that carry a password, a sign-in token or a signature. */
const DATABASE_ADDRESS = /mongodb(?:\+srv)?:\/\/\S+/g;
const QUERY = /\?[^\s"']+/g;

/**
 * An error in one line that can be shown: what the browser and the database
 * say of a failure may quote the address they were at.
 */
export const safeMessage = (error: unknown): string => {
  const isError = typeof error === 'object' && error !== null && 'message' in error;
  if (!isError || typeof error.message !== 'string') return 'unknown';
  const [firstLine = ''] = error.message.split('\n');
  return firstLine.replaceAll(DATABASE_ADDRESS, '***').replaceAll(QUERY, '?***');
};
