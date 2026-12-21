/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { deleteRows } from '@/test-utils/contract-db/contract-database';
import { fieldsOf, keysOf, undefinedPaths } from '@/test-utils/contract-db/graph-shape';
import { IMAGE_FIELDS } from '@/test-utils/contract-db/public-graph-fields';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { PurchaseRepository } from './purchase-repository';

// Contract: a buyer's collection on a real MongoDB, as the collection page
// and route read it. Purchases come newest first, each with its release:
// the release's images, its credits in credit order with each artist's
// gate fields, every active format that holds a file (a file row, or a
// legacy file name) with its first track only, and the buyer's own
// download row. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const buyer = new ObjectId().toHexString();
const otherBuyer = new ObjectId().toHexString();
const AT = (day: number): Date => new Date(Date.UTC(2026, 2, day));
const ARTIST_FIELDS = [
  'id',
  'firstName',
  'surname',
  'displayName',
  'slug',
  'publishedOn',
  'deletedOn',
];
const ids: Record<string, string> = {};

const purchase = (userId: string, releaseId: string, day: number): Promise<string> =>
  seed('releasePurchase', {
    userId,
    releaseId,
    stripePaymentIntentId: `${prefix}${randomUUID()}`,
    stripeSessionId: undefined,
    purchasedAt: AT(day),
  });

beforeAll(async () => {
  ids.older = await seed('release', { title: `${prefix}older` });
  ids.newer = await seed('release', { title: `${prefix}newer`, coverArt: 'cover.jpg' });
  // Stored first, sorted last: the collection reads images in stored order.
  ids.storedFirst = await seed('image', { releaseId: ids.newer, sortOrder: 1 });
  ids.storedSecond = await seed('image', { releaseId: ids.newer, sortOrder: 0 });
  ids.lead = await seed('artist', { displayName: 'Lead', publishedOn: AT(1) });
  ids.guest = await seed('artist', { displayName: 'Guest', deletedOn: AT(2) });
  await seed('artistRelease', { artistId: ids.guest, releaseId: ids.newer, position: 1 });
  await seed('artistRelease', { artistId: ids.lead, releaseId: ids.newer, position: 0 });
  ids.mp3 = await seed('releaseDigitalFormat', { releaseId: ids.newer, formatType: 'MP3_320KBPS' });
  await seed('releaseDigitalFormatFile', {
    formatId: ids.mp3,
    trackNumber: 2,
    fileName: 'b.mp3',
    s3Key: 'k/b',
  });
  await seed('releaseDigitalFormatFile', {
    formatId: ids.mp3,
    trackNumber: 1,
    fileName: 'a.mp3',
    s3Key: 'k/a',
  });
  ids.legacy = await seed('releaseDigitalFormat', {
    releaseId: ids.newer,
    formatType: 'WAV',
    fileName: 'all.zip',
  });
  ids.withdrawn = await seed('releaseDigitalFormat', {
    releaseId: ids.newer,
    formatType: 'FLAC',
    fileName: 'gone.zip',
    deletedAt: AT(3),
  });
  await seed('releaseDigitalFormat', {
    releaseId: ids.newer,
    formatType: 'AAC',
    fileName: undefined,
  });
  await seed('releaseDigitalFormat', {
    releaseId: ids.newer,
    formatType: 'ALAC',
    fileName: null,
  });
  await seed('releaseDownload', {
    userId: buyer,
    releaseId: ids.newer,
    downloadCount: 3,
    lastDownloadedAt: AT(4),
  });
  await seed('releaseDownload', { userId: otherBuyer, releaseId: ids.newer, downloadCount: 9 });
  await purchase(buyer, ids.older, 1);
  ids.newerPurchase = await purchase(buyer, ids.newer, 5);
  await purchase(otherBuyer, ids.newer, 6);
});

afterAll(async () => {
  await deleteRows('releasePurchase', { userId: [buyer, otherBuyer] });
  await removeSeeded();
});

describe('PurchaseRepository.findAllByUser (Docker Mongo contract)', () => {
  it('lists the buyer’s purchases alone, newest first, each with its release', async () => {
    const collection = await PurchaseRepository.findAllByUser(buyer);

    expect({
      purchases: collection.map(({ id, release }) => [id, release.title]),
      purchaseKeys: keysOf(collection[0] ?? {}),
      releaseKeys: keysOf(collection[0]?.release ?? {}),
      undefinedPaths: undefinedPaths(collection),
    }).toEqual({
      purchases: [
        [ids.newerPurchase, `${prefix}newer`],
        [expect.any(String), `${prefix}older`],
      ],
      purchaseKeys: fieldsOf(
        ['id', 'userId', 'releaseId', 'amountPaid', 'currency', 'stripePaymentIntentId'],
        ['stripeSessionId', 'confirmationEmailSentAt', 'refundedAt', 'purchasedAt', 'release']
      ),
      releaseKeys: fieldsOf(
        ['id', 'title', 'coverArt', 'images', 'artistReleases', 'digitalFormats'],
        ['releaseDownloads']
      ),
      undefinedPaths: [],
    });
  });

  it('carries the release’s images whole, and its credits in order with gate fields', async () => {
    const [{ release }] = await PurchaseRepository.findAllByUser(buyer);

    expect({
      images: release.images.map(({ id }) => id),
      imageKeys: keysOf(release.images[0] ?? {}),
      credits: release.artistReleases.map(({ artist }) => artist.displayName),
      creditKeys: keysOf(release.artistReleases[0] ?? {}),
      artistKeys: keysOf(release.artistReleases[0]?.artist ?? {}),
      gone: release.artistReleases[1]?.artist.deletedOn,
    }).toEqual({
      images: [ids.storedFirst, ids.storedSecond],
      imageKeys: fieldsOf(IMAGE_FIELDS),
      credits: ['Lead', 'Guest'],
      creditKeys: ['artist'],
      artistKeys: fieldsOf(ARTIST_FIELDS),
      gone: AT(2),
    });
  });

  it('carries every active format holding a file, with its first track, and the buyer’s downloads', async () => {
    const [{ release }, { release: older }] = await PurchaseRepository.findAllByUser(buyer);

    expect({
      formats: release.digitalFormats,
      downloads: release.releaseDownloads,
      olderFormats: older.digitalFormats,
      olderDownloads: older.releaseDownloads,
    }).toEqual({
      formats: [
        { formatType: 'MP3_320KBPS', fileName: null, files: [{ fileName: 'a.mp3', s3Key: 'k/a' }] },
        { formatType: 'WAV', fileName: 'all.zip', files: [] },
      ],
      downloads: [{ downloadCount: 3, lastDownloadedAt: AT(4) }],
      olderFormats: [],
      olderDownloads: [],
    });
  });
});
