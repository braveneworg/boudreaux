/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { openDesk } from './desk';

import type { ToolDatabase } from '../../database/open-database';
import type { Browser } from '@playwright/test';

/** A browser whose pages do as they are told, and which counts the contexts left open. */
const browserWhere = (goto: () => Promise<void>) => {
  let open = 0;
  const page = {
    goto,
    url: () => '',
    waitForURL: async () => undefined,
    locator: () => ({ waitFor: async () => undefined, fill: async () => undefined }),
    getByRole: () => ({ click: async () => undefined }),
  };
  const newContext = async () => {
    open += 1;
    return {
      setDefaultTimeout: () => undefined,
      on: () => undefined,
      route: async () => undefined,
      storageState: async () => ({ cookies: [], origins: [] }),
      newPage: async () => page,
      close: async () => {
        open -= 1;
      },
    };
  };
  // Safe: all of a browser that the desk uses.
  return { browser: { newContext } as unknown as Browser, openContexts: () => open };
};

// Safe: all of the database that the desk reads.
const database = {
  find: async () => [{ identifier: 'magic-link:the-token' }],
} as unknown as ToolDatabase;

describe('openDesk', () => {
  it('leaves nothing open when a page does not load', async () => {
    let loads = true;
    const { browser, openContexts } = browserWhere(async () => {
      if (!loads) throw new Error('net::ERR_TIMED_OUT');
    });
    const desk = openDesk({ browser, siteUrl: 'http://localhost:3199', database, look: {} });
    await desk.signIn('side-b-bot');
    loads = false;

    await expect(desk.open('side-b-bot', '/community')).rejects.toThrow('ERR_TIMED_OUT');

    expect(openContexts()).toBe(0);
  });

  it('opens nothing for a bot that has not signed in', async () => {
    const { browser } = browserWhere(async () => undefined);
    const desk = openDesk({ browser, siteUrl: 'http://localhost:3199', database, look: {} });

    await expect(desk.open('side-b-bot', '/community')).rejects.toThrow('has not signed in');
  });
});
