/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { NewRow } from '../database/open-database';

/** The video that carries the stored poster candidates and the long description. */
export const GOLF_TITLE = 'E2E Video Golf';

/**
 * More than 500 characters, so the admin listing clamps it behind the
 * gradient and the expand arrow. It names the artist and carries quotes, as a
 * generated description does.
 */
const LONG_DESCRIPTION =
  'E2E Video Golf is an informational feature from E2E Artist Three, produced ' +
  'for the E2E catalogue to exercise long-description layouts end to end. ' +
  'Reviewers called it "a remarkably thorough walkthrough of the label\'s ' +
  'process" — E2E Weekly — and praised its pacing across every chapter of the ' +
  'runtime. E2E Artist Three assembled the piece from studio footage, tour ' +
  'archives, and interview fragments, and its closing segment was described ' +
  'as "the most honest minute the channel has published" — E2E Quarterly. ' +
  'This seeded prose intentionally runs past five hundred characters so the ' +
  'admin listing clamps it behind the gradient and expand arrow.';

/**
 * Golf's stored poster candidates. `atSeconds` names each thumbnail, and a
 * pick is checked against the addresses. The `.invalid` host never resolves:
 * the thumbnails render unoptimized and show a broken image. No `posterUrl`
 * points at one, so the strip starts with nothing chosen.
 */
export const POSTER_CANDIDATE_FRAMES = [3.7, 6.5, 9.3].map((atSeconds, index) => ({
  url: `https://cdn.e2e.invalid/media/videos/e2e/e2e-video-golf/poster-candidate-${index + 1}.jpg`,
  atSeconds,
  score: 10 + index,
}));

type VideoSeed = Pick<NewRow<'video'>, 'title' | 'artist' | 'category' | 'releasedOn'> & {
  durationSeconds: number;
  publishedAt?: null;
  archivedAt?: Date;
};

const PUBLISHED_AT = new Date('2026-01-10T00:00:00.000Z');

const VIDEO_SEEDS: VideoSeed[] = [
  {
    title: 'E2E Video Alpha',
    artist: 'E2E Artist One',
    category: 'MUSIC',
    releasedOn: new Date('2026-01-07T00:00:00.000Z'),
    durationSeconds: 125,
  },
  {
    title: 'E2E Video Bravo',
    artist: 'E2E Artist Two',
    category: 'INFORMATIONAL',
    releasedOn: new Date('2026-01-06T00:00:00.000Z'),
    durationSeconds: 95,
  },
  {
    title: 'E2E Video Charlie',
    artist: 'E2E Artist One',
    category: 'MUSIC',
    releasedOn: new Date('2026-01-05T00:00:00.000Z'),
    durationSeconds: 210,
  },
  {
    title: 'E2E Video Delta',
    artist: 'E2E Artist Three',
    category: 'INFORMATIONAL',
    releasedOn: new Date('2026-01-04T00:00:00.000Z'),
    durationSeconds: 60,
  },
  {
    title: 'E2E Video Echo',
    artist: 'E2E Artist Two',
    category: 'MUSIC',
    releasedOn: new Date('2026-01-03T00:00:00.000Z'),
    durationSeconds: 180,
  },
  {
    title: 'E2E Video Foxtrot',
    artist: 'E2E Artist One',
    category: 'MUSIC',
    releasedOn: new Date('2026-01-02T00:00:00.000Z'),
    durationSeconds: 145,
  },
  {
    title: 'E2E Video Golf',
    artist: 'E2E Artist Three',
    category: 'INFORMATIONAL',
    releasedOn: new Date('2026-01-01T00:00:00.000Z'),
    durationSeconds: 75,
  },
  {
    title: 'E2E Video Draft',
    artist: 'E2E Artist One',
    category: 'MUSIC',
    releasedOn: new Date('2026-01-08T00:00:00.000Z'),
    durationSeconds: 100,
    publishedAt: null,
  },
  {
    title: 'E2E Video Archived',
    artist: 'E2E Artist Two',
    category: 'INFORMATIONAL',
    releasedOn: new Date('2026-01-09T00:00:00.000Z'),
    durationSeconds: 90,
    archivedAt: new Date('2026-01-11T00:00:00.000Z'),
  },
];

/** A video of the seeds, its file and description named after its title. */
export const videoRow = (
  seed: Omit<VideoSeed, 'publishedAt'> & { publishedAt?: Date | null }
): NewRow<'video'> => {
  const slug = seed.title.toLowerCase().replace(/\s+/g, '-');
  return {
    s3Key: `media/videos/e2e/${slug}.mp4`,
    fileName: `${slug}.mp4`,
    mimeType: 'video/mp4',
    fileSize: BigInt(1048576),
    posterUrl: null,
    publishedAt: PUBLISHED_AT,
    description: `${seed.title} description for E2E.`,
    ...seed,
  };
};

/**
 * The videos of the development database and of the end-to-end one: seven
 * published, a draft and an archived one. The end-to-end specs assert on
 * their titles, order and counts.
 */
export const defaultVideoRows = (): Array<NewRow<'video'>> =>
  VIDEO_SEEDS.map((seed) => ({
    ...videoRow(seed),
    ...(seed.title === GOLF_TITLE
      ? { posterCandidates: POSTER_CANDIDATE_FRAMES, description: LONG_DESCRIPTION }
      : {}),
  }));
