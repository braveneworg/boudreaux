/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import * as filterKit from './filter-kit';
import { isPresent, isUnsetOr } from './where-kit';

import type { Prisma } from '@prisma/client';

/**
 * Bio-media `where` fragments, shared by `ArtistBioImage` and `ArtistBioLink`.
 * Both carry `origin` — `generated` (owned by the bio job) or `custom` (owned
 * by a human, kept through regeneration; ADR-0008) — and rows written before
 * the field existed have it null or absent, which regeneration treats as
 * generated. Proved by `bio-media-where.contract.spec.ts`.
 */
export const bioMediaWhere = {
  /** Owned by a human: survives regeneration. */
  custom: { origin: 'custom' },
  /** Owned by the bio job, or legacy (null or absent): regeneration replaces it. */
  generatedOrLegacy: isUnsetOr('origin', 'generated'),
} as const satisfies Record<
  string,
  Prisma.ArtistBioImageWhereInput & Prisma.ArtistBioLinkWhereInput
>;

/** The bio-media rules as Mongo filters: the same rows as {@link bioMediaWhere}. */
export const bioMediaFilter = {
  /** Owned by a human: survives regeneration. */
  custom: { origin: 'custom' },
  /** Owned by the bio job, or legacy (null or absent): regeneration replaces it. */
  generatedOrLegacy: filterKit.isUnsetOr('origin', 'generated'),
};

/**
 * A row a human has chosen as a display image: `displayOrder: { gte: 0 }`
 * matches only numbers — null and absent both fail (ADR-0008).
 */
const chosen = { displayOrder: { gte: 0 } } as const satisfies Prisma.ArtistBioImageWhereInput;

/**
 * Bio-image `where` fragments. Proved by
 * `bio-image-display-where.contract.spec.ts`.
 */
export const bioImageWhere = {
  /** The human's chosen rows — what the publish gate counts (ADR-0019). */
  chosen,
  /**
   * The rows an index card's display image can come from: a human's chosen
   * row or the job's suggested row. No DB-level take belongs beside it: Mongo
   * sorts nulls first, so a cap would return unchosen rows; the artist page
   * model resolves after the read (`cardDisplayImages`).
   */
  displayCandidate: { OR: [chosen, { isPrimary: true }] },
  /**
   * The rows the artist page's display images can come from, every tier
   * included: a human's chosen row, or a row whose alt is set (the fallback
   * tiers take nothing else). The same rule on takes holds; the artist page
   * model resolves after the read.
   */
  pageCandidate: { OR: [chosen, isPresent('alt')] },
} as const satisfies Record<string, Prisma.ArtistBioImageWhereInput>;

/**
 * The bio-image rules as Mongoose filters, for the repositories that have
 * switched (ADR-0036). `$gte: 0` matches only numbers, as `gte` did. Proved
 * beside the `where` forms by `bio-image-display-where.contract.spec.ts`.
 */
const chosenFilter = { displayOrder: { $gte: 0 } } as const;

// Not `as const`: a Mongoose filter takes `$or` as a mutable array.
export const bioImageFilter = {
  /** The human's chosen rows — what the publish gate counts (ADR-0019). */
  chosen: chosenFilter,
  /** A chosen row or the job's suggested row: an index card's display image. */
  displayCandidate: { $or: [chosenFilter, { isPrimary: true }] },
  /** A chosen row or a row whose alt is set: the artist page's display images. */
  pageCandidate: { $or: [chosenFilter, filterKit.isPresent('alt')] },
};

/**
 * Bio-link `where` fragments. A link plays the **reference** role unless it
 * explicitly opted out (`reference: false`, an image-source-only row); legacy
 * rows have the field null or absent and read as reference links.
 */
export const bioLinkWhere = {
  reference: isUnsetOr('reference', true),
} as const satisfies Record<string, Prisma.ArtistBioLinkWhereInput>;

/** The bio-link rules as Mongo filters: the same rows as {@link bioLinkWhere}. */
export const bioLinkFilter = {
  reference: filterKit.isUnsetOr('reference', true),
};
