/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { chromium, type BrowserContext } from '@playwright/test';

import { appointCrew } from '../browser/crew';
import { openDesk, type Desk } from '../browser/desk';
import { showPublished, withoutDecoration } from '../browser/outside';
import { BOTS } from '../plan/cast';
import { SHELF_FOLDER, fileShelf } from './file-shelf';
import { inLanes, withTries } from './lanes';
import { localReencoder } from './reencoder';
import { buildSite, isBuilt, startSite } from './site';
import { startStandIn } from './stand-in';

import type { ToolDatabase } from '../../database/open-database';
import type { Place } from './place';

/** Signing in asks Cloudflare each time, which is not made for crowds. */
const DOORS = 4;
const SIGN_IN_TRIES = 3;

interface BackstageInput {
  place: Place;
  database: ToolDatabase;
  keepsBuild: boolean;
  /** Signs the bots in and gives them their roles, for a run in which they do something. */
  hasCast: boolean;
  say: (line: string) => void;
}

/** All that stands between the bots and the board, up and running. */
export interface Backstage {
  /** For work nobody watches. The cast, when there is one, has signed in and has its roles. */
  desk: Desk;
  /** Prepares a browser context somebody will look at. */
  dress: (context: BrowserContext) => Promise<void>;
  /** Says when the run was interrupted, and nothing more should be started. */
  signal: AbortSignal;
  close: () => Promise<void>;
}

const signEveryoneIn = async (desk: Desk): Promise<void> => {
  const [failure] = await inLanes(BOTS, DOORS, ({ username }) =>
    withTries(SIGN_IN_TRIES, () => desk.signIn(username))
  );
  // A visit by one who is not signed in fails, so there is no use in going on.
  if (failure) throw new Error('Not every bot could sign in', { cause: failure });
};

/**
 * Builds and starts the site on the run's database, with AWS stood in for,
 * opens the browser, and brings every bot in with the role it plays.
 */
export const openBackstage = async (input: BackstageInput): Promise<Backstage> => {
  const { place, database, keepsBuild, hasCast, say } = input;
  const { storage } = place;
  const closing: Array<() => Promise<void> | void> = [];
  const close = async (): Promise<void> => {
    for (const shut of closing.splice(0).reverse()) await shut();
  };

  try {
    if (!keepsBuild || !isBuilt()) {
      say('Building the site');
      await buildSite();
    }
    const shelf = fileShelf(SHELF_FOLDER);
    const reencoder = localReencoder(storage, () => standIn.url);
    closing.push(reencoder.stop);
    const standIn = await startStandIn({
      shelf: storage.isLocal ? shelf : null,
      runJob: reencoder.run,
    });
    closing.push(standIn.close);
    const site = await startSite(place, standIn.url);
    closing.push(site.stop);

    const browser = await chromium.launch({ channel: 'chrome' });
    closing.push(() => browser.close());
    // Ctrl-C shuts the browser, every visit fails, and the run ends as any other does.
    // It stays listening: with nobody left to hear it, a second one ends the run half cleaned up.
    const interrupted = new AbortController();
    const interrupt = (): void => {
      interrupted.abort(new Error('The run was interrupted'));
      void browser.close();
    };
    process.on('SIGINT', interrupt);
    closing.push(() => void process.off('SIGINT', interrupt));

    const desk = openDesk({
      browser,
      siteUrl: site.url,
      database,
      look: { prepare: withoutDecoration },
    });
    if (hasCast) {
      say(`Signing in ${BOTS.length} bots`);
      await signEveryoneIn(desk);
      await appointCrew(desk);
    }

    const dress = async (context: BrowserContext): Promise<void> => {
      if (storage.isLocal) await showPublished(context, { shelf, bucket: storage.mediaBucket });
    };
    return { desk, dress, signal: interrupted.signal, close };
  } catch (error) {
    await close();
    throw error;
  }
};
