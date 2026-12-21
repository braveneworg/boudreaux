/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isPresent, isUnset } from './filter-kit';

/**
 * Featured-artist filters for Mongoose. A row is published by stamping
 * `publishedOn`, and runs from `featuredOn` until `featuredUntil`, which is
 * usually absent, not null, on a row featured indefinitely; the filter kit's
 * `isUnset` matches both. Proved by `featured-artist-filter.contract.spec.ts`.
 */
export const featuredArtistWhere = {
  /** Published: `publishedOn` holds a date. */
  published: isPresent('publishedOn'),
  /** Unpublished: `publishedOn` null or absent (admin draft filter). */
  unpublished: isUnset('publishedOn'),
} as const;

/** The featured window at `now`: begun, and open-ended or not yet over. */
export const featuredWindowAt = (
  now: Date
): {
  featuredOn: { $lte: Date };
  $or: [{ featuredUntil: null }, { featuredUntil: { $gte: Date } }];
} => ({
  featuredOn: { $lte: now },
  $or: [isUnset('featuredUntil'), { featuredUntil: { $gte: now } }],
});
