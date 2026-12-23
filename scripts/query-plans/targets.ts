/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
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

/**
 * The queries this slow-query pass indexed. Filters/sorts mirror what the
 * repositories issue (see the repository file noted on each entry).
 */
export const TARGETS: QueryTarget[] = [
  {
    // artist-repository.ts findMany (admin listing) — sort on createdAt.
    label: 'Artist admin listing (sort createdAt desc)',
    model: 'artist',
    filter: {},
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
    // featured-artist-repository.ts findFeatured (carousel). Regression guard:
    // the publishedOn filter is `$ne null` (a range), so the sort can only be
    // served by the existing featuredOn index — this asserts that holds.
    label: 'FeaturedArtist.findFeatured (carousel)',
    model: 'featuredArtist',
    filter: {
      publishedOn: { $ne: null },
      featuredOn: { $lte: new Date('2026-06-17T00:00:00Z') },
      $or: [
        { featuredUntil: null },
        { featuredUntil: { $exists: false } },
        { featuredUntil: { $gte: new Date('2026-06-17T00:00:00Z') } },
      ],
    },
    sort: { featuredOn: -1 },
    acceptableLeadingFields: ['featuredOn'],
  },
  {
    // release-repository.ts findPublished (public catalog). Regression guard:
    // served by the existing releasedOn index (publishedAt is `$ne null`, a
    // range, so it cannot provide the sort order).
    label: 'Release.findPublished (public catalog)',
    model: 'release',
    filter: {
      publishedAt: { $ne: null },
      $or: [{ deletedOn: null }, { deletedOn: { $exists: false } }],
    },
    sort: { releasedOn: -1 },
    acceptableLeadingFields: ['releasedOn'],
  },

  // --- slow-query hardening pass (2026-07-14) ---
  // Four indexes that close a genuine gap (the query was NOT index-served
  // before). `requiredKeyPrefix` asserts the specific compound index is
  // considered, not merely a pre-existing index sharing the leading field.
  // RED before the index is added; GREEN after `pnpm run db:indexes`.
  {
    // featured-artist-repository.ts findAll — [position asc, featuredOn desc].
    label: 'FeaturedArtist.findAll (position + featuredOn)',
    model: 'featuredArtist',
    filter: {},
    sort: { position: 1, featuredOn: -1 },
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
    filter: {
      allowSmsNotifications: true,
      $and: [{ phone: { $ne: null } }, { phone: { $ne: '' } }],
    },
    acceptableLeadingFields: ['allowSmsNotifications'],
    requiredKeyPrefix: ['allowSmsNotifications', 'phone'],
  },
  {
    // release-repository.ts published count — publishedAt `$ne null` filter.
    label: 'Release published count (publishedAt)',
    model: 'release',
    filter: {
      publishedAt: { $ne: null },
      $or: [{ deletedOn: null }, { deletedOn: { $exists: false } }],
    },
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
