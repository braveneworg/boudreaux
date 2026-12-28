/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { createServer } from 'node:net';

/**
 * Nothing is served here. A port is let go of however a program ends, a
 * crash included, which a file that says "running" is not.
 */
const PORT = 3198;

const isTaken = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'EADDRINUSE';

/**
 * Keeps every other run on this machine from starting, whatever database it
 * is for: it would build the site anew under the one that is going, and
 * sign its bots out.
 *
 * @returns What lets the next run start.
 * @throws When another one is going.
 */
export const oneRunAtATime = async (port = PORT): Promise<() => Promise<void>> => {
  const server = createServer();
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
  } catch (error) {
    if (!isTaken(error)) throw error;
    throw new Error(
      'The board bot is already running on this machine. Wait for it, or stop it with Ctrl-C',
      { cause: error }
    );
  }
  // A run that fails before it lets go must not be kept from ending.
  server.unref();
  return () =>
    new Promise((resolve) => {
      server.close(() => resolve());
    });
};
