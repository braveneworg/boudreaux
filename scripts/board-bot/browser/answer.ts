/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BrowserContext, Route } from '@playwright/test';

/**
 * Has a browser context answer some requests itself. A handler that fails
 * fails the request it was for, and the visit hears of it from its page.
 * Playwright waits for no handler, so its error would end the whole run.
 */
export const answerRequests = (
  context: BrowserContext,
  requests: string | ((url: URL) => boolean),
  handle: (route: Route) => Promise<void>
): Promise<unknown> =>
  context.route(requests, async (route) => {
    try {
      await handle(route);
    } catch {
      // Refused in its turn when the page is closed, and then nobody waits for the answer.
      await route.abort().catch(() => undefined);
    }
  });
