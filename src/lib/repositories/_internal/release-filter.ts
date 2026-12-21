/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isPresent, isUnset } from './filter-kit';

/**
 * Release filters: the release states and the admin published filter. Every
 * repository read of a Release composes these, or the listed Release rule
 * (`listedRelease` in `visibility.ts`), instead of spelling `publishedAt` /
 * `deletedOn` by hand, and `release-filter.contract.spec.ts` proves each one
 * against Docker Mongo.
 *
 * "Public" always implies "not deleted": a public read uses `listedRelease`.
 * `published` is the admin's alone, and matches deleted releases too.
 */
export const releaseFilter = {
  /** Not soft-deleted — `deletedOn` is null or absent. */
  notDeleted: isUnset('deletedOn'),

  /** Published — `publishedAt` holds a date; deleted releases included. */
  published: isPresent('publishedAt'),

  /** Never published — `publishedAt` is null or absent (admin draft filter). */
  unpublished: isUnset('publishedAt'),
} as const;

/** The admin's "published?" tri-state as a Mongo filter; `undefined` asks for nothing. */
export const publicationFilter = (published: boolean | undefined): object => {
  if (published === undefined) return {};
  return published ? releaseFilter.published : releaseFilter.unpublished;
};
