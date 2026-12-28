/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { stripVTControlCharacters } from 'node:util';

/** Addresses that carry a password, a sign-in token or a signature. */
const DATABASE_ADDRESS = /mongodb(?:\+srv)?:\/\/\S+/g;
const QUERY = /\?[^\s"']+/g;
/** What the browser's log of a call says it waited for. */
const WAITED_FOR = /^\s*- (waiting for .+)$/m;
/** The id of a row: failures that differ in it alone are the same one. */
const ID = /[0-9a-f]{24}/g;

/**
 * An error in one line that can be shown: what the browser and the database
 * say of a failure may quote the address they were at.
 */
export const safeMessage = (error: unknown): string => {
  const isError = typeof error === 'object' && error !== null && 'message' in error;
  if (!isError || typeof error.message !== 'string') return 'unknown';
  // The browser's log comes in colours, as for a terminal.
  const message = stripVTControlCharacters(error.message);
  const [firstLine = ''] = message.split('\n');
  const waitedFor = WAITED_FOR.exec(message)?.at(1);
  const told = waitedFor
    ? `${firstLine.replace(/\.$/, '')}, ${waitedFor.replaceAll(ID, '…')}`
    : firstLine;
  return told.replaceAll(DATABASE_ADDRESS, '***').replaceAll(QUERY, '?***');
};
