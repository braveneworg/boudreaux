/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { answerRequests } from './answer';

import type { FileShelf } from '../run/file-shelf';
import type { BrowserContext } from '@playwright/test';

/** What a page can do without while nobody looks at it. */
const DECORATION = new Set(['image', 'font', 'media']);

/**
 * Leaves out the pictures and typefaces of a page no person sees. A run
 * opens a thousand pages, and the live site's CDN would send them for each.
 */
export const withoutDecoration = async (context: BrowserContext): Promise<void> => {
  await answerRequests(context, '**/*', async (route) => {
    if (DECORATION.has(route.request().resourceType())) await route.abort();
    else await route.fallback();
  });
};

/** Where the live site shows what the board published. */
const PUBLISHED = 'https://cdn.fakefourrecords.com/media/submissions/**';

/** The files a Docker run published: on which shelf, and in which bucket there. */
interface PublishedFiles {
  shelf: FileShelf;
  bucket: string;
}

/**
 * Shows the files the board published to a shelf at the address the site
 * gives them: on the live site the CDN reads them from the media bucket.
 */
export const showPublished = async (
  context: BrowserContext,
  { shelf, bucket }: PublishedFiles
): Promise<void> => {
  await answerRequests(context, PUBLISHED, async (route) => {
    const file = await shelf.get(`/${bucket}${new URL(route.request().url()).pathname}`);
    await route.fulfill(
      file ? { status: 200, contentType: file.type, body: file.body } : { status: 404 }
    );
  });
};
