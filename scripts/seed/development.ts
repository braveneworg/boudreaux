/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { DEFAULT_ARTISTS_WITH_URLS } from './artist-rows';
import { defaultVideoRows } from './video-rows';
import { EVERY_ROW } from '../database/filters';

import type { ToolDatabase } from '../database/open-database';

const DAY_MS = 24 * 60 * 60 * 1000;
const daysFrom = (now: Date, days: number): Date => new Date(now.getTime() + days * DAY_MS);

/**
 * Store the default artists and their links in place of every artist there
 * is. Refused, as nothing is removed, while an artist is still credited on a
 * release or a video.
 */
const seedArtists = async (database: ToolDatabase): Promise<void> => {
  // Read first: removing an artist keeps its links, and clears whose they were.
  const links = await database.find('url', { artistId: { $ne: null } });
  await database.remove('artist', EVERY_ROW);
  await database.remove('url', { _id: { $in: links.map(({ id }) => id) } });

  const artists = await database.createMany(
    'artist',
    DEFAULT_ARTISTS_WITH_URLS.map(({ artist }) => artist)
  );
  await database.createMany(
    'url',
    DEFAULT_ARTISTS_WITH_URLS.flatMap(({ urls }, index) =>
      urls.map((url) => ({ ...url, artistId: artists.at(index)?.id }))
    )
  );
  console.info('✅ Created default artists with URLs.');
};

/** Store the five banner slots, dated from now so that a seeded database shows them. */
const seedBanners = async (database: ToolDatabase, addedById: string): Promise<void> => {
  await database.remove('bannerNotification', EVERY_ROW);
  const now = new Date();
  const banners = [
    {
      slotNumber: 1,
      content: 'Welcome to <b>Brave New Org</b> — Discover new music from independent artists',
      textColor: '#ffffff',
      backgroundColor: '#16213e',
      displayFrom: now,
      displayUntil: daysFrom(now, 30),
    },
    {
      slotNumber: 2,
      content: 'New Release Available — Check out our latest album',
      textColor: '#ffd700',
      backgroundColor: '#533483',
      displayFrom: now,
      displayUntil: daysFrom(now, 14),
    },
    {
      slotNumber: 3,
      content: 'Live Show This Weekend — Join us for an unforgettable night',
      textColor: '#ff6b6b',
      backgroundColor: '#000000',
      displayFrom: now,
      displayUntil: daysFrom(now, 7),
    },
    {
      slotNumber: 4,
      content: 'Subscribe to Our Newsletter — Stay updated with the latest releases',
      textColor: '#ffffff',
      backgroundColor: '#e94560',
      displayFrom: now,
      displayUntil: daysFrom(now, 60),
    },
    {
      slotNumber: 5,
      content: 'Limited Edition Vinyl — Get yours before they are gone!',
      textColor: '#ffeb3b',
      backgroundColor: '#1a1a2e',
      displayFrom: now,
      displayUntil: daysFrom(now, 21),
    },
  ];
  await database.createMany(
    'bannerNotification',
    banners.map((banner) => ({ ...banner, addedById }))
  );
  console.info(`✅ Created ${banners.length} banner notifications.`);
};

/** A sample file of each format, of the size an album usually has. */
const SAMPLE_FORMATS = [
  {
    formatType: 'MP3_320KBPS',
    extension: 'mp3',
    label: 'MP3 320kbps',
    bytes: 45_000_000,
    mimeType: 'audio/mpeg',
  },
  {
    formatType: 'FLAC',
    extension: 'flac',
    label: 'FLAC',
    bytes: 180_000_000,
    mimeType: 'audio/flac',
  },
  { formatType: 'WAV', extension: 'wav', label: 'WAV', bytes: 420_000_000, mimeType: 'audio/wav' },
  { formatType: 'AAC', extension: 'aac', label: 'AAC', bytes: 38_000_000, mimeType: 'audio/aac' },
] as const;

/** Give the first release, when there is one, a sample file in each format. */
const seedSampleFormats = async (database: ToolDatabase): Promise<void> => {
  const [release] = await database.find('release', EVERY_ROW);
  if (!release) {
    console.warn(
      '⚠️ No releases found in database. Skipping digital format seeding. Create releases first.'
    );
    return;
  }
  for (const { formatType, extension, label, bytes, mimeType } of SAMPLE_FORMATS) {
    const file = {
      s3Key: `releases/${release.id}/digital-formats/${formatType}/sample-${Date.now()}.${extension}`,
      fileName: `${release.title} - ${label}.${extension}`,
      fileSize: BigInt(bytes),
    };
    const sameFormat = { releaseId: release.id, formatType };
    if ((await database.count('releaseDigitalFormat', sameFormat)) > 0) {
      await database.update('releaseDigitalFormat', sameFormat, file);
    } else {
      await database.create('releaseDigitalFormat', {
        ...sameFormat,
        ...file,
        mimeType,
        uploadedAt: new Date(),
      });
    }
  }
  console.info(`✅ Gave ${release.title} its sample digital formats.`);
};

/** Store each default video that is not there yet, told by its title. */
const seedVideos = async (database: ToolDatabase): Promise<void> => {
  const rows = defaultVideoRows();
  const stored = await database.find('video', { title: { $in: rows.map(({ title }) => title) } });
  const titles = new Set(stored.map(({ title }) => title));
  const missing = rows.filter(({ title }) => !titles.has(title));
  await database.createMany('video', missing);
  console.info(
    `✅ Created ${missing.length} default videos (${rows.length - missing.length} already existed).`
  );
};

/** Fill a development database. Run again, it leaves no second copy of anything. */
export const seedDevelopment = async (
  database: ToolDatabase,
  adminUserId: string
): Promise<void> => {
  await seedArtists(database);
  await seedBanners(database, adminUserId);
  await seedSampleFormats(database);
  await seedVideos(database);
};
