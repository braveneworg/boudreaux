/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The one order of every spotlight listing: by `position`, then the newest
 * `featuredOn` first. The home carousel and the admin listing both sort by
 * it, and `scripts/query-plans/targets.ts` plans both reads with it.
 */
export const spotlightSort = { position: 1, featuredOn: -1 } as const;
