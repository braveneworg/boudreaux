/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { pickForUpload, relayUploads } from './uploads';

import type { BrowserContext, Page, Route } from '@playwright/test';

const SITE = 'http://localhost:3199';
const UPLOAD = 'https://bucket.example.com/uploads/a?X-Amz-Signature=x';

/** A route as the browser hands it over, for a request of a page that picked a file. */
const routeOf = (method: string) => {
  const page = {} as Page;
  pickForUpload(page, { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('drawn') });
  const route = {
    request: () => ({
      method: () => method,
      url: () => UPLOAD,
      frame: () => ({ page: () => page }),
    }),
    fulfill: vi.fn(async () => undefined),
    fallback: vi.fn(async () => undefined),
    abort: vi.fn(async () => undefined),
  };
  // Safe: all of a route that the relay uses.
  return { route, asRoute: route as unknown as Route };
};

const relayOf = async (): Promise<(route: Route) => Promise<void>> => {
  const added = vi.fn();
  await relayUploads({ route: added } as unknown as BrowserContext, SITE);
  return added.mock.calls[0][1];
};

describe('relayUploads', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hands the file on as it was picked, and answers as the storage does', async () => {
    const fetched = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetched);
    const { route, asRoute } = routeOf('PUT');

    await (
      await relayOf()
    )(asRoute);

    expect(fetched).toHaveBeenCalledWith(UPLOAD, {
      method: 'PUT',
      headers: { 'content-type': 'image/png' },
      body: new Uint8Array(Buffer.from('drawn')),
    });
    expect(route.fulfill).toHaveBeenCalledWith({
      status: 200,
      headers: { 'access-control-allow-origin': SITE },
    });
  });

  it('fails the upload, and not the run, when the storage does not answer', async () => {
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('ECONNRESET')));
    const { route, asRoute } = routeOf('PUT');

    await expect((await relayOf())(asRoute)).resolves.toBeUndefined();

    expect(route.abort).toHaveBeenCalledOnce();
  });

  it('takes no harm when the page is closed meanwhile', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 200 }));
    const { route, asRoute } = routeOf('PUT');
    const closed = async (): Promise<undefined> => Promise.reject(new Error('Target closed'));
    route.fulfill.mockImplementation(closed);
    route.abort.mockImplementation(closed);

    await expect((await relayOf())(asRoute)).resolves.toBeUndefined();
  });

  it('allows the browser its upload before it sends it', async () => {
    const { route, asRoute } = routeOf('OPTIONS');

    await (
      await relayOf()
    )(asRoute);

    expect(route.fulfill).toHaveBeenCalledWith(expect.objectContaining({ status: 204 }));
  });
});
