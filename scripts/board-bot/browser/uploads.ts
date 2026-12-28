/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { answerRequests } from './answer';

import type { BrowserContext, Page, Route } from '@playwright/test';

/** A file a bot picks. */
export interface PickedFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** The file each page is about to upload. The browser does not show a file's bytes to a route. */
const picked = new WeakMap<Page, PickedFile>();

/** Says what a page is about to upload, before its file field is given it. */
export const pickForUpload = (page: Page, file: PickedFile): void => {
  picked.set(page, file);
};

const isUpload = (url: URL): boolean =>
  url.pathname.includes('/uploads/') && url.searchParams.has('X-Amz-Signature');

/**
 * Hands the browser's uploads on to the storage. The bucket takes them from
 * the live site's address only, and the bot's copy has another; the upload
 * itself is as the site signed it.
 */
export const relayUploads = async (context: BrowserContext, siteUrl: string): Promise<void> => {
  const relay = async (route: Route): Promise<void> => {
    const request = route.request();
    const page = request.frame().page();
    const file = picked.get(page);
    const allowed = { 'access-control-allow-origin': siteUrl };
    if (request.method() === 'OPTIONS') {
      const headers = {
        'access-control-allow-methods': 'PUT',
        'access-control-allow-headers': '*',
      };
      await route.fulfill({ status: 204, headers: { ...allowed, ...headers } });
      return;
    }
    if (request.method() !== 'PUT' || !file) {
      await route.fallback();
      return;
    }
    const answer = await fetch(request.url(), {
      method: 'PUT',
      headers: { 'content-type': file.mimeType },
      body: new Uint8Array(file.buffer),
    });
    await route.fulfill({ status: answer.status, headers: allowed });
  };

  await answerRequests(context, isUpload, relay);
};
