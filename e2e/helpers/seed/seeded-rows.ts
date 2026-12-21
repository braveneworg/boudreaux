/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/** 1×1 transparent PNG — always loads, never triggers onError in <Image>. */
export const PLACEHOLDER_COVER_ART =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIABQABNjN9GQAAAABJRl5ErkJggg==';

/**
 * E2E database URL — always uses the local Docker MongoDB container.
 * Never reads from process.env.DATABASE_URL to prevent accidentally
 * wiping a remote Atlas database during test seeding.
 */

/**
 * Deterministic id of the dedicated bio-palette artist used by
 * `admin-bio-palettes.spec.ts`. Seeded with `bioStatus: 'succeeded'` plus
 * persisted bio link/image rows so the palettes render on load without
 * running a generation.
 */
export const BIO_PALETTE_ARTIST_ID = '65a1b2c3d4e5f6a7b8c9d1a1';

/**
 * Deterministic id of the dedicated artist used by
 * `admin/bio-media-palettes.spec.ts` for the filter, click-to-insert, and
 * persistence test. Left without a bioStatus so the palettes do not render on
 * load — the spec triggers a fresh generation to get the deterministic fixture
 * output (press link + cover image). No releases are linked so the fixture
 * produces exactly 2 links (Wikipedia + press) and 2 images (photo + cover).
 */
export const BIO_FILTER_INSERT_ARTIST_ID = '65a1b2c3d4e5f6a7b8c9d1a2';

/**
 * Deterministic id of the dedicated artist used by
 * `admin/bio-custom-media-survival.spec.ts`. Left without a bioStatus so the
 * palettes do not render on load — the spec triggers a fresh generation, adds a
 * custom link, then regenerates to prove the custom row survives. A DEDICATED
 * artist keeps that (destructive, DB-mutating) regenerate off the artists other
 * bio specs target, so the specs stay parallel-safe under CI workers.
 */
export const BIO_CUSTOM_MEDIA_ARTIST_ID = '65a1b2c3d4e5f6a7b8c9d1a3';

/**
 * Deterministic ids for the video-enrichment E2E fixtures
 * (admin-video-enrichment.spec.ts). Both videos are published AND archived so
 * they are invisible to every listing assertion (public /videos excludes
 * archived; the admin default/published/unpublished views exclude archived);
 * the spec reaches them by direct URL.
 */
export const ENRICH_MUSIC_VIDEO_ID = '65a1b2c3d4e5f6a7b8c9d2b1';
export const ENRICH_INFO_VIDEO_ID = '65a1b2c3d4e5f6a7b8c9d2b2';
export const ENRICH_LEAD_ARTIST_ID = '65a1b2c3d4e5f6a7b8c9d2a1';
export const ENRICH_GUEST_ARTIST_ID = '65a1b2c3d4e5f6a7b8c9d2a2';
export const ENRICH_NARRATOR_ARTIST_ID = '65a1b2c3d4e5f6a7b8c9d2a3';

/**
 * Deterministic id of the Producer seeded for the video uploader v2 E2E specs
 * (admin-video-form.spec.ts). The producers combobox hits the search API, so a
 * persisted row is required. One Producer does NOT change video counts.
 */
export const E2E_PRODUCER_ONE_ID = '65a1b2c3d4e5f6a7b8c9d4c1';

/**
 * Deterministic id of the future-dated "scheduled" video seeded for the
 * publish-scheduling E2E spec (admin-video-publish-scheduling.spec.ts). Its
 * `publishedAt` is set far in the future so `publishedAt > now`, which means:
 *   - The admin list shows it with a "Scheduled" badge.
 *   - The public /videos listing (publishedAt ≤ now) excludes it.
 *   - VideoRepository.count({ published: true }) excludes it → draft count += 1.
 * releasedOn is set inside the existing range so sort assertions still pass.
 */
export const SCHEDULED_VIDEO_ID = '65a1b2c3d4e5f6a7b8c9d4d1';

/**
 * Deterministic ids for the video artist-review E2E fixtures
 * (admin-video-artist-review.spec.ts). The artist is seeded with a known
 * displayName so the name-lookup chip renders deterministically. The video is
 * published AND archived so it is invisible to listing specs but reachable by
 * direct URL. Both IDs are unique — no other spec references them, so these
 * fixtures are parallel-safe read-only anchors.
 */
export const REVIEW_ARTIST_ID = '65a1b2c3d4e5f6a7b8c9d3a1';
export const REVIEW_VIDEO_ID = '65a1b2c3d4e5f6a7b8c9d3b1';

/**
 * Deterministic id of the published video carrying stored poster candidates
 * (admin-video-poster-select.spec.ts). It is the existing 'E2E Video Golf' row
 * — pinning its id lets the spec open the edit page by direct URL, the way the
 * enrichment and review specs do, instead of paging the admin list (whose
 * "Load More" footer auto-loads and cannot be clicked reliably).
 *
 * Golf is INFORMATIONAL, so its edit page renders no enrichment panel to race,
 * and it is the OLDEST published video (releasedOn 2026-01-01) — the listing
 * specs assert only its title, position, and the row counts, never its poster.
 * The select spec mutates only `posterUrl` and restores it in `finally`.
 */
export const POSTER_CANDIDATES_VIDEO_ID = '65a1b2c3d4e5f6a7b8c9d5b1';

/**
 * Title of the public playlist owned by "User B" (the existing admin seed
 * user) for the playlist media-search E2E flow. The regular user's media
 * search only surfaces OTHER users' public playlists, so the admin-owned
 * fixture is visible to the `userPage` specs.
 */
export const PUBLIC_PLAYLIST_TITLE = 'E2E Public Mix B';

/**
 * Snapshot title of the public playlist's first item. Carries a unique token
 * that matches NO track/release/video/artist title, so searching it surfaces
 * the item exclusively under the "From public playlists" group (snapshots are
 * by-design copies — the item still references a real seeded MP3_320KBPS file
 * and re-resolves to its live row for display).
 */
export const PUBLIC_PLAYLIST_SNAPSHOT_TITLE = 'Zebra Crossing Cut';
