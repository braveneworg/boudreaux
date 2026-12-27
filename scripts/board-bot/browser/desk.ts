/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOTS } from '../plan/cast';
import { relayUploads } from './uploads';

import type { ToolDatabase } from '../../database/open-database';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test';

/** How long anything on a page may take. The live database is an ocean of milliseconds away. */
export const PATIENCE_MS = 20_000;

/** Every bot's place at the browser: signed in once, and then opened wherever it is needed. */
export interface Desk {
  /** Signs a bot in through the site's own form, with the link it is sent. */
  signIn: (username: string) => Promise<void>;
  /** A page of its own for a bot who signed in, at a path. The caller closes its context. */
  open: (username: string, path: string) => Promise<Page>;
}

interface DeskParts {
  browser: Browser;
  siteUrl: string;
  database: ToolDatabase;
  /** Prepares each new browser context: what a run on Docker shows its pictures with. */
  prepare?: (context: BrowserContext) => Promise<void>;
  /** What each context is made with: a clip's screen, say. */
  options?: BrowserContextOptions;
}

type SignedIn = Awaited<ReturnType<BrowserContext['storageState']>>;

/** An address for each bot, as if each sat at a connection of its own; none can be a real one. */
const addressOf = (username: string): string =>
  `10.44.0.${BOTS.findIndex((bot) => bot.username === username) + 1}`;

/** Waits until the board answers a click: the server sends its buttons before their handlers. */
export const waitForBoard = (page: Page): Promise<void> =>
  page.locator('[data-board][data-hydrated="true"]').waitFor();

/** The token of the newest link sent to an address. */
const newestToken = async (database: ToolDatabase, email: string): Promise<string> => {
  const sent = await database.find('verification', { value: { $regex: `"${email}"` } });
  const token = sent.at(-1)?.identifier.split(':').at(-1);
  if (!token) throw new Error('No sign-in link was stored');
  return token;
};

export const openDesk = ({ browser, siteUrl, database, prepare, options }: DeskParts): Desk => {
  const signedIn = new Map<string, SignedIn>();

  const contextFor = async (username: string): Promise<BrowserContext> => {
    const address = addressOf(username);
    const context = await browser.newContext({
      baseURL: siteUrl,
      // As nginx sends them: the site reads the one, and its sign-in the other.
      extraHTTPHeaders: { 'x-real-ip': address, 'x-forwarded-for': address },
      // The site lets the browser upload to the real storage only: see `relayUploads`.
      bypassCSP: true,
      reducedMotion: 'reduce',
      storageState: signedIn.get(username),
      ...options,
    });
    context.setDefaultTimeout(PATIENCE_MS);
    await relayUploads(context, siteUrl);
    await prepare?.(context);
    return context;
  };

  return {
    signIn: async (username) => {
      const context = await contextFor(username);
      try {
        const page = await context.newPage();
        const email = BOTS.find((bot) => bot.username === username)?.email ?? '';
        await page.goto('/signin');
        await page.locator('input#email').fill(email);
        await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
        await page.waitForURL(/\/success\//);
        const token = await newestToken(database, email);
        await page.goto(`/api/auth/magic-link/verify?token=${token}&callbackURL=%2Fcommunity`);
        await waitForBoard(page);
        signedIn.set(username, await context.storageState());
      } finally {
        await context.close();
      }
    },
    open: async (username, path) => {
      if (!signedIn.has(username)) throw new Error(`${username} has not signed in`);
      const page = await (await contextFor(username)).newPage();
      await page.goto(path);
      await waitForBoard(page);
      return page;
    },
  };
};
