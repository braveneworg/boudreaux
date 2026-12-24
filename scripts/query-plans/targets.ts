/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { artistFilter } from '@/lib/repositories/_internal/artist-filter';
import {
  featuredArtistWhere,
  featuredWindowAt,
} from '@/lib/repositories/_internal/featured-artist-filter';
import { spotlightSort } from '@/lib/repositories/_internal/featured-artist-order';
import { allOf } from '@/lib/repositories/_internal/filter-kit';
import { publicationFilter, releaseFilter } from '@/lib/repositories/_internal/release-filter';
import { userFilter } from '@/lib/repositories/_internal/user-filter';
import { listedRelease } from '@/lib/repositories/_internal/visibility';

import type { ModelKey } from '@fakefour/data-models';

/** A query to verify, as the `find` the repository issues. */
export interface QueryTarget {
  /** Human label for the report. */
  label: string;
  /** The model queried, by the name the application calls it. */
  model: ModelKey;
  /** The `find` filter. */
  filter: Record<string, unknown>;
  /** Optional sort, e.g. `{ createdAt: -1 }`. */
  sort?: Record<string, 1 | -1>;
  /**
   * Acceptable leading index fields. The target passes if any considered
   * IXSCAN is keyed on one of these as its first field (so a pre-existing
   * single-field index that already serves the query counts as a pass).
   */
  acceptableLeadingFields: string[];
  /**
   * Optional stronger assertion: the SPECIFIC covering index must be
   * considered, identified by the leading key fields its keyPattern must begin
   * with (in order). Unlike `acceptableLeadingFields` (any index sharing the
   * leading field passes), this proves the exact compound index is applicable —
   * needed where a pre-existing single-field index shares the leading field but
   * does not cover the sort or an extra range/equality predicate.
   */
  requiredKeyPrefix?: string[];
}

/** The moment the carousel read is planned at. */
const CAROUSEL_AT = new Date('2026-06-17T00:00:00Z');

/**
 * The queries this slow-query pass indexed, each as the read its repository
 * sends (see the repository file noted on each entry). A null test is never
 * written here: it comes from the fragment the repository builds its filter
 * from (`src/lib/repositories/_internal/`), and changes when that does.
 * `targets.spec.ts` calls each repository and fails when a target's filter
 * or sort is not the one it sent, so a new target names its repository call
 * there.
 */
export const TARGETS: QueryTarget[] = [
  {
    // artist-repository.ts findMany (admin listing, no filter chosen): the
    // soft-deleted are left out — sort on createdAt.
    label: 'Artist admin listing (sort createdAt desc)',
    model: 'artist',
    filter: allOf(artistFilter.notDeleted),
    sort: { createdAt: -1 },
    acceptableLeadingFields: ['createdAt'],
  },
  {
    // user-repository.ts findAdmins — equality filter on role.
    label: 'User.findAdmins (role = admin)',
    model: 'user',
    filter: { role: 'admin' },
    acceptableLeadingFields: ['role'],
  },
  {
    // featured-artist-repository.ts findFeatured (carousel): the published
    // spotlights inside their window, by position then newest. Held to the
    // [position, featuredOn] index, which gives that order with no sort in
    // memory. An index led by featuredOn applies to the window's start and
    // cannot give the order, so one alone does not pass this target.
    label: 'FeaturedArtist.findFeatured (carousel)',
    model: 'featuredArtist',
    filter: { ...featuredArtistWhere.published, ...featuredWindowAt(CAROUSEL_AT) },
    sort: spotlightSort,
    acceptableLeadingFields: ['position'],
    requiredKeyPrefix: ['position', 'featuredOn'],
  },
  {
    // release-repository.ts findPublished (public catalog). Regression guard:
    // served by the existing releasedOn index (publishedAt is `$ne null`, a
    // range, so it cannot provide the sort order).
    label: 'Release.findPublished (public catalog)',
    model: 'release',
    filter: listedRelease.filter,
    sort: { releasedOn: -1 },
    acceptableLeadingFields: ['releasedOn'],
  },

  // --- slow-query hardening pass (2026-07-14) ---
  // Four indexes that close a genuine gap (the query was NOT index-served
  // before). `requiredKeyPrefix` asserts the specific compound index is
  // considered, not merely a pre-existing index sharing the leading field.
  // RED before the index is added; GREEN after `pnpm run db:indexes`.
  {
    // featured-artist-repository.ts findAll (admin listing, no filter chosen)
    // — [position asc, featuredOn desc].
    label: 'FeaturedArtist.findAll (position + featuredOn)',
    model: 'featuredArtist',
    filter: {},
    sort: spotlightSort,
    acceptableLeadingFields: ['position'],
    requiredKeyPrefix: ['position', 'featuredOn'],
  },
  {
    // tours/venue-repository.ts findRecent — createdAt desc sort.
    label: 'Venue.findRecent (createdAt sort)',
    model: 'venue',
    filter: {},
    sort: { createdAt: -1 },
    acceptableLeadingFields: ['createdAt'],
    requiredKeyPrefix: ['createdAt'],
  },
  {
    // user-repository.ts findSmsOptedInUsers — opted-in + phone set.
    label: 'User.findSmsOptedInUsers (allowSmsNotifications + phone)',
    model: 'user',
    filter: userFilter.smsReachable,
    acceptableLeadingFields: ['allowSmsNotifications'],
    requiredKeyPrefix: ['allowSmsNotifications', 'phone'],
  },
  {
    // release-repository.ts count, published only (admin dashboard): not
    // soft-deleted, and publishedAt `$ne null`.
    label: 'Release published count (publishedAt)',
    model: 'release',
    filter: { ...releaseFilter.notDeleted, ...publicationFilter(true) },
    acceptableLeadingFields: ['publishedAt'],
    requiredKeyPrefix: ['publishedAt'],
  },

  // --- board Trending (2026-12-23) ---
  {
    // board-vote-repository.ts countByTopicSince: the votes since a moment,
    // counted by topic. The board polls it, and without an index that leads
    // with createdAt it read every vote ever cast. The repository issues an
    // aggregate; this is its $match. It proves the index applies to the
    // range, not that the count is answered from the index alone.
    label: 'BoardVote.countByTopicSince (createdAt range)',
    model: 'boardVote',
    filter: { createdAt: { $gte: new Date('2026-12-16T00:00:00Z') } },
    acceptableLeadingFields: ['createdAt'],
    requiredKeyPrefix: ['createdAt', 'topicId'],
  },
];
