/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/**
 * The one ordering of a release's credits: by stored `position`, then by
 * `_id` for rows that predate the field (absent, which sorts first and reads
 * as 0), which is the order they were inserted in. Position 0 is the **album
 * artist**. Every read of a release's credits sorts by this:
 * `credit-order.spec.ts` scans for one that does not. The 2026-10-03
 * credit-order work left one load (the artist page's) in Mongo's natural
 * order while every release read ordered by position; after a reorder the
 * two pages named different album artists. Proved by
 * `artist-credit-repository.contract.spec.ts`.
 */
export const creditSort = { position: 1, _id: 1 } as const;
