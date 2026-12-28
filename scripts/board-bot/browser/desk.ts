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
  /** A browser context somebody will look at: a bot who signed in, or a visitor. The caller closes it. */
  seat: (username: string | null, look: Look) => Promise<BrowserContext>;
  /** The path that signs a bot in, from the newest email the site wrote it. */
  linkFor: (username: string) => Promise<string>;
}

/** What a browser context is made for. */
export interface Look {
  /** Its screen, say. */
  options?: BrowserContextOptions;
  /** Has the context answer some requests itself. */
  prepare?: (context: BrowserContext) => Promise<void>;
}

interface DeskParts {
  browser: Browser;
  siteUrl: string;
  database: ToolDatabase;
  /** How the pages look that nobody watches. */
  look: Look;
  /** Told each time a page of a bot's reads the board, which allows so many reads a minute. */
  onRead?: (username: string) => void;
}

const isBoardRead = ({ pathname }: URL): boolean => pathname.startsWith('/api/board/');

type SignedIn = Awaited<ReturnType<BrowserContext['storageState']>>;

/** An address for each bot, as if each sat at a connection of its own; none can be a real one. */
const addressOf = (username: string | null): string =>
  `10.44.0.${BOTS.findIndex((bot) => bot.username === username) + 1}`;

/** Waits until the board answers a click: the server sends its buttons before their handlers. */
export const waitForBoard = (page: Page): Promise<void> =>
  page.locator('[data-board][data-hydrated="true"]').waitFor();

/**
 * Opens a path without waiting for all it shows: a picture from a host that
 * does not answer would hold it up, and the board says itself when it is ready.
 */
export const goTo = async (page: Page, path: string): Promise<void> => {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
};

const addressBook = (username: string): string =>
  BOTS.find((bot) => bot.username === username)?.email ?? '';

/** The token of the newest link sent to an address. */
const newestToken = async (database: ToolDatabase, email: string): Promise<string> => {
  const sent = await database.find('verification', { value: { $regex: `"${email}"` } });
  const token = sent.at(-1)?.identifier.split(':').at(-1);
  if (!token) throw new Error('No sign-in link was stored');
  return token;
};

export const openDesk = ({ browser, siteUrl, database, look, onRead }: DeskParts): Desk => {
  const signedIn = new Map<string, SignedIn>();

  const seat: Desk['seat'] = async (username, { options, prepare }) => {
    const address = addressOf(username);
    const context = await browser.newContext({
      baseURL: siteUrl,
      // As nginx sends them: the site reads the one, and its sign-in the other.
      extraHTTPHeaders: { 'x-real-ip': address, 'x-forwarded-for': address },
      // The site lets the browser upload to the real storage only: see `relayUploads`.
      bypassCSP: true,
      reducedMotion: 'reduce',
      storageState: username ? signedIn.get(username) : undefined,
      ...options,
    });
    context.setDefaultTimeout(PATIENCE_MS);
    context.on('request', (request) => {
      if (username && isBoardRead(new URL(request.url()))) onRead?.(username);
    });
    await relayUploads(context, siteUrl);
    await prepare?.(context);
    return context;
  };

  const linkFor = async (username: string): Promise<string> => {
    const token = await newestToken(database, addressBook(username));
    return `/api/auth/magic-link/verify?token=${token}&callbackURL=%2Fcommunity`;
  };

  return {
    seat,
    linkFor,
    signIn: async (username) => {
      const context = await seat(username, look);
      try {
        const page = await context.newPage();
        await goTo(page, '/signin');
        await page.locator('input#email').fill(addressBook(username));
        await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
        await page.waitForURL(/\/success\//);
        await goTo(page, await linkFor(username));
        await waitForBoard(page);
        signedIn.set(username, await context.storageState());
      } finally {
        await context.close();
      }
    },
    open: async (username, path) => {
      if (!signedIn.has(username)) throw new Error(`${username} has not signed in`);
      const context = await seat(username, look);
      try {
        const page = await context.newPage();
        await goTo(page, path);
        await waitForBoard(page);
        return page;
      } catch (error) {
        // Whoever asked has no page to close it by.
        await context.close();
        throw error;
      }
    },
  };
};
