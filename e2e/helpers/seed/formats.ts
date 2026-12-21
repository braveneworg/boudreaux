/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { TEST_USERS } from './users';
import { database } from '../e2e-database';

import type { SeededCatalogue } from './catalogue';
import type { NewRow } from '../../../scripts/database/open-database';

/** A seeded track file, for the rows that point at one. */
export interface SeededTrackFile {
  id: string;
  releaseId: string;
}

/** Every seeded file plays for 210 seconds. */
export const TRACK_SECONDS = 210;

/** A format, and what its one track file is like. */
interface SampleFormat {
  formatType: string;
  extension: string;
  bytes: bigint;
  mimeType: string;
}

const MP3: SampleFormat = {
  formatType: 'MP3_320KBPS',
  extension: 'mp3',
  bytes: BigInt(5_000_000),
  mimeType: 'audio/mpeg',
};

const OTHER_FORMATS: SampleFormat[] = [
  { formatType: 'FLAC', extension: 'flac', bytes: BigInt(30_000_000), mimeType: 'audio/flac' },
  { formatType: 'WAV', extension: 'wav', bytes: BigInt(50_000_000), mimeType: 'audio/wav' },
  { formatType: 'AAC', extension: 'm4a', bytes: BigInt(8_000_000), mimeType: 'audio/aac' },
];

/** Give a release one format with one track file in it. */
const seedFormat = async (
  releaseId: string,
  title: string,
  { formatType, extension, bytes, mimeType }: SampleFormat
): Promise<{ formatId: string; file: SeededTrackFile }> => {
  const format = await database.create('releaseDigitalFormat', {
    releaseId,
    formatType,
    trackCount: 1,
    totalFileSize: bytes,
    deletedAt: null,
  });
  const fileName = `01-track.${extension}`;
  const file = await database.create('releaseDigitalFormatFile', {
    formatId: format.id,
    trackNumber: 1,
    title,
    duration: TRACK_SECONDS,
    s3Key: `releases/${releaseId}/audio/${formatType.toLowerCase()}/${fileName}`,
    fileName,
    fileSize: bytes,
    mimeType,
  });
  return { formatId: format.id, file: { id: file.id, releaseId } };
};

/**
 * The featured artist of the admin's list and edit views, and of the home
 * page's spotlight grid. `publishedOn` is what the grid asks for: without it
 * the grid falls back to the newest releases, and no run would exercise the
 * spotlight. It plays E2E Album One, so its card opens a playable modal.
 */
const seedSpotlight = async (
  artistId: string,
  releaseId: string,
  digitalFormatId: string
): Promise<void> => {
  const spotlight: NewRow<'featuredArtist'> = {
    displayName: 'E2E Featured Artist',
    description: 'Seeded featured artist for admin edit e2e coverage.',
    position: 0,
    featuredOn: new Date(),
    publishedOn: new Date(),
    releaseId,
    digitalFormatId,
  };
  const { id } = await database.create('featuredArtist', spotlight);
  await database.update('artist', { _id: artistId }, { featuredArtistId: id });
};

/**
 * Make the three albums playable, each by one MP3, and answer the first two
 * files. E2E Album One has every format, for the download and purchase flows:
 * MP3 and AAC are the free ones. The regular user has bought it.
 */
export const seedFormats = async ({
  artist,
  albumOne,
  albumTwo,
  albumThree,
}: SeededCatalogue): Promise<{ alpha: SeededTrackFile; beta: SeededTrackFile }> => {
  const alpha = await seedFormat(albumOne.id, 'E2E Track Alpha', MP3);
  const beta = await seedFormat(albumTwo.id, 'E2E Track Beta', MP3);
  await seedFormat(albumThree.id, 'E2E Track Gamma', MP3);
  for (const format of OTHER_FORMATS) {
    await seedFormat(albumOne.id, 'E2E Track Alpha', format);
  }
  await seedSpotlight(artist.id, albumOne.id, alpha.formatId);

  await database.create('releasePurchase', {
    userId: TEST_USERS.regular.id,
    releaseId: albumOne.id,
    amountPaid: 799,
    stripePaymentIntentId: 'pi_e2e_test_purchase_album_one',
    stripeSessionId: 'cs_e2e_test_session_album_one',
    refundedAt: null,
    confirmationEmailSentAt: null,
    purchasedAt: new Date(),
  });
  return { alpha: alpha.file, beta: beta.file };
};
