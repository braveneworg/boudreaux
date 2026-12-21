/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isPresent, isUnsetOr } from './filter-kit';

/**
 * Bio-media filters, shared by `ArtistBioImage` and `ArtistBioLink`. Both
 * carry `origin`: `generated` (owned by the bio job) or `custom` (owned by a
 * human, kept through regeneration; ADR-0008). Rows written before the field
 * existed have it null or absent, which regeneration treats as generated.
 * Proved by `bio-media-filter.contract.spec.ts`.
 */
export const bioMediaFilter = {
  /** Owned by a human: survives regeneration. */
  custom: { origin: 'custom' },
  /** Owned by the bio job, or legacy (null or absent): regeneration replaces it. */
  generatedOrLegacy: isUnsetOr('origin', 'generated'),
};

/** A row a human has chosen as a display image. `$gte: 0` matches only numbers (ADR-0008). */
const chosen = { displayOrder: { $gte: 0 } } as const;

/**
 * Bio-image filters. Proved by `bio-image-display-filter.contract.spec.ts`.
 *
 * No limit on the query belongs beside a candidate filter: MongoDB sorts
 * nulls first, so a cap would return unchosen rows. The artist page model
 * picks after the read (`cardDisplayImages`).
 */
// Not `as const`: a Mongoose filter takes `$or` as a mutable array.
export const bioImageFilter = {
  /** The human's chosen rows: what the publish gate counts (ADR-0019). */
  chosen,
  /** A chosen row or the job's suggested row: an index card's display image. */
  displayCandidate: { $or: [chosen, { isPrimary: true }] },
  /**
   * A chosen row or a row whose alt is set: the artist page's display images,
   * every tier included. The fallback tiers take nothing else.
   */
  pageCandidate: { $or: [chosen, isPresent('alt')] },
};

/**
 * Bio-link filters. A link plays the **reference** role unless it explicitly
 * opted out (`reference: false`, an image-source-only row); legacy rows have
 * the field null or absent and read as reference links.
 */
export const bioLinkFilter = {
  reference: isUnsetOr('reference', true),
};
