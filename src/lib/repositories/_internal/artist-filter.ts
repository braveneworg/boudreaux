/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Artist filters for Mongoose: the artist states and the ADR-0015 credit
 * gates, the counterpart of `artist-where.ts`. The public artist rule itself
 * is `publicArtist.filter` in `visibility.ts`.
 */

import { isPresent, isUnset } from './filter-kit';

/** Artist state filters on the null-safe kit. */
export const artistFilter = {
  /** Not soft-deleted — `deletedOn` is null or absent. */
  notDeleted: isUnset('deletedOn'),

  /** Soft-deleted — `deletedOn` holds a date. */
  deleted: isPresent('deletedOn'),

  /** Never published — `publishedOn` is null or absent. */
  unpublished: isUnset('publishedOn'),
} as const;

/** Hidden only for want of a `publishedOn`: never published, not deleted. */
export const awaitingConfirmationGate = {
  ...artistFilter.unpublished,
  ...artistFilter.notDeleted,
} as const;

/** Hidden whatever `publishedOn` says: soft-deleted. */
export const staysHiddenGate = artistFilter.deleted;
