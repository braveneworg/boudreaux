/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { createInterface } from 'node:readline/promises';

/** Asks whoever started the script to type a phrase, and answers whether they did. */
export const typesPhrase = async (question: string, phrase: string): Promise<boolean> => {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await terminal.question(`${question}\nType "${phrase}" to go on: `)).trim() === phrase;
  } finally {
    terminal.close();
  }
};
