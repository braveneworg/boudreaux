/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { createServer } from 'node:net';

import { oneRunAtATime } from './one-run';

/** A port nobody listens on, so that specs side by side do not meet. */
const freePort = (): Promise<number> =>
  new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => resolve(typeof address === 'object' && address ? address.port : 0));
    });
  });

describe('oneRunAtATime', () => {
  it('refuses a second run while the first one goes', async () => {
    const port = await freePort();
    const letGo = await oneRunAtATime(port);

    await expect(oneRunAtATime(port)).rejects.toThrow(
      'The board bot is already running on this machine. Wait for it, or stop it with Ctrl-C'
    );
    await letGo();
  });

  it('lets the next one start once the first has ended', async () => {
    const port = await freePort();
    await (
      await oneRunAtATime(port)
    )();

    const letGo = await oneRunAtATime(port);

    await expect(letGo()).resolves.toBeUndefined();
  });

  it('says so when it cannot tell', async () => {
    await expect(oneRunAtATime(-1)).rejects.toThrow();
  });
});
