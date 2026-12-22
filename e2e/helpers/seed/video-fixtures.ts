/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ENRICH_GUEST_ARTIST_ID,
  ENRICH_INFO_VIDEO_ID,
  ENRICH_LEAD_ARTIST_ID,
  ENRICH_MUSIC_VIDEO_ID,
  ENRICH_NARRATOR_ARTIST_ID,
  REVIEW_ARTIST_ID,
  REVIEW_VIDEO_ID,
} from './seeded-rows';
import { videoRow } from '../../../scripts/seed/video-rows';
import { database } from '../e2e-database';

/** Archived, so no listing shows these videos; the specs open them by address. */
const ARCHIVED_AT = new Date('2026-01-11T00:00:00.000Z');

/**
 * Seed the dedicated video-enrichment fixtures: two probed videos (MUSIC +
 * INFORMATIONAL) and the shell artists their artist strings split into — the
 * MUSIC video's 'E2E Enrich Lead feat. E2E Enrich Guest' and the INFORMATIONAL
 * video's creator 'E2E Enrich Narrator' (every category enriches once it names
 * an artist, so the narrator needs a join row for the run to have linked
 * artists). Slugs/displayNames match the canonical findOrCreateByName
 * derivation so a Run in the spec attaches suggestions to THESE rows instead of
 * creating duplicates. The artists' createdAt is pinned to 2020 so they sort
 * last in the admin artists list and never become the first-listed artist the
 * bio-generation spec regenerates.
 */
export const seedEnrichmentFixtures = async (): Promise<void> => {
  await database.createMany('artist', [
    {
      _id: ENRICH_LEAD_ARTIST_ID,
      firstName: 'E2E',
      surname: 'Enrich Lead',
      slug: 'e2e-enrich-lead',
      displayName: 'E2E Enrich Lead',
      createdAt: new Date('2020-01-04T00:00:00Z'),
    },
    {
      _id: ENRICH_GUEST_ARTIST_ID,
      firstName: 'E2E',
      surname: 'Enrich Guest',
      slug: 'e2e-enrich-guest',
      displayName: 'E2E Enrich Guest',
      createdAt: new Date('2020-01-05T00:00:00Z'),
    },
    {
      _id: ENRICH_NARRATOR_ARTIST_ID,
      firstName: 'E2E',
      surname: 'Enrich Narrator',
      slug: 'e2e-enrich-narrator',
      displayName: 'E2E Enrich Narrator',
      createdAt: new Date('2020-01-06T00:00:00Z'),
    },
  ]);

  // Probe scalars the technical-card assertions pin ('1920×1080', '4.8 Mbps',
  // '23.98 fps'). These MUST equal videoProbeFixture.normalized: every
  // enrichment Run re-probes and persists it, so any divergence would silently
  // change the card after the first run (and break the assertions on a retry).
  // That coupling is now enforced by a spec — videoProbeFixture.normalized is
  // asserted to equal normalizeProbe(videoProbeFixture.raw(...)) — so these
  // values track the real normalizer rather than a hand-written guess.
  // releasedOn intentionally differs from the fixture's releasedOn suggestion
  // (2020-06-01) so the suggestion is emitted.
  const probeScalars = {
    probedAt: new Date('2026-02-02T00:00:00.000Z'),
    container: 'mov,mp4,m4a,3gp,3g2,mj2',
    width: 1920,
    height: 1080,
    videoCodec: 'h264',
    audioCodec: 'aac',
    bitrateKbps: 4800,
    frameRate: 23.98,
    audioChannels: 2,
    audioSampleRateHz: 48000,
  };

  await database.createMany('video', [
    {
      ...videoRow({
        title: 'E2E Enrich Hotel',
        artist: 'E2E Enrich Lead feat. E2E Enrich Guest',
        category: 'MUSIC',
        releasedOn: new Date('2026-02-01T00:00:00.000Z'),
        durationSeconds: 200,
        archivedAt: ARCHIVED_AT,
      }),
      _id: ENRICH_MUSIC_VIDEO_ID,
      ...probeScalars,
    },
    {
      ...videoRow({
        title: 'E2E Enrich India',
        artist: 'E2E Enrich Narrator',
        category: 'INFORMATIONAL',
        releasedOn: new Date('2026-01-31T00:00:00.000Z'),
        durationSeconds: 100,
        archivedAt: ARCHIVED_AT,
      }),
      _id: ENRICH_INFO_VIDEO_ID,
      ...probeScalars,
    },
  ]);

  // The one video credit on a live video: Alpha credits the public
  // `e2e-artist`, so the home search lists it under that artist's "Videos" and
  // `/videos?artist=e2e-artist` holds it alone. Both rows exist by now.
  const [creditedVideo, creditedArtist] = await Promise.all([
    database.get('video', { title: 'E2E Video Alpha' }),
    database.get('artist', { slug: 'e2e-artist' }),
  ]);

  await database.createMany('videoArtist', [
    {
      videoId: creditedVideo.id,
      artistId: creditedArtist.id,
      role: 'PRIMARY',
      sortOrder: 0,
    },
    {
      videoId: ENRICH_MUSIC_VIDEO_ID,
      artistId: ENRICH_LEAD_ARTIST_ID,
      role: 'PRIMARY',
      sortOrder: 0,
    },
    {
      videoId: ENRICH_MUSIC_VIDEO_ID,
      artistId: ENRICH_GUEST_ARTIST_ID,
      role: 'FEATURED',
      sortOrder: 1,
    },
    {
      videoId: ENRICH_INFO_VIDEO_ID,
      artistId: ENRICH_NARRATOR_ARTIST_ID,
      role: 'PRIMARY',
      sortOrder: 0,
    },
  ]);
};

/**
 * Seed the dedicated video artist-review fixtures: one matchable artist and one
 * MUSIC video whose `artist` string contains that artist's name so the review
 * section renders a "Links to existing artist" chip on the edit page. The video
 * is published AND archived — invisible to listing assertions, reachable by
 * direct URL. The artist's displayName is pinned to 'E2E Review Lead' so the
 * chip text is deterministic. createdAt is pinned to 2020 so it sorts after the
 * real artists and never becomes the first result in admin lists.
 */
export const seedReviewFixtures = async (): Promise<void> => {
  await database.createMany('artist', [
    {
      _id: REVIEW_ARTIST_ID,
      firstName: 'E2E',
      surname: 'Review Lead',
      slug: 'e2e-review-lead',
      displayName: 'E2E Review Lead',
      createdAt: new Date('2020-01-06T00:00:00Z'),
    },
  ]);

  await database.createMany('video', [
    {
      ...videoRow({
        title: 'E2E Review Video',
        artist: 'E2E Review Lead',
        category: 'MUSIC',
        releasedOn: new Date('2026-03-01T00:00:00.000Z'),
        durationSeconds: 180,
        archivedAt: ARCHIVED_AT,
      }),
      _id: REVIEW_VIDEO_ID,
      s3Key: `media/videos/${REVIEW_VIDEO_ID}/review-video.mp4`,
      fileName: 'review-video.mp4',
      description: 'E2E Review Video description.',
    },
  ]);
};
