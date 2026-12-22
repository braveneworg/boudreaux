/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isPresent, isUnset } from './filter-kit';

/**
 * Video filters. A Video is a **draft** until `publishedAt` is stamped; the
 * stamp is its go-live moment, which may lie in the future (**scheduled**)
 * or the past (**live**). `archivedAt` works the same way for the archive.
 * Each spreads beside the others: a state filter names only its own field.
 * Proved by `video-filter.contract.spec.ts`.
 */
export const videoFilter = {
  /** Draft: no go-live moment recorded — `publishedAt` null or absent. */
  draft: isUnset('publishedAt'),
  /** Published: a go-live moment is recorded, past or future (scheduled ∪ live). */
  published: isPresent('publishedAt'),
  /** Archived: `archivedAt` holds a date. */
  archived: isPresent('archivedAt'),
  /** Not archived: `archivedAt` null or absent. */
  notArchived: isUnset('archivedAt'),
} as const;

/** Live at `now`: the go-live moment has arrived. */
export const liveVideoFilter = (now: Date): { publishedAt: { $ne: null; $lte: Date } } => ({
  publishedAt: { ...videoFilter.published.publishedAt, $lte: now },
});

/** Public at `now`: not archived and live. What every public video read filters on. */
export const publicVideoFilter = (now: Date): object => ({
  ...videoFilter.notArchived,
  ...liveVideoFilter(now),
});
