/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId, type Document } from 'mongodb';

import { deleteRows, insertRow, readDocument } from './contract-database';
import { createThroughLibrary } from './data-library';
import { shapeOf, type SeedRow } from './documents';

import type { ContractModel } from './stored-rows';

// Contract: a row seeded through the driver is stored in the same document as
// one the application's own library writes: the same fields, the same BSON
// types, the same defaults, and nothing where nothing was given. Without it a
// spec could pass on documents production never holds. Runs only under
// `pnpm run test:db`.
//
// Every id field is named in its model's sample, so one missing from the
// table's `objectIds` fails here. Each case stores and removes its own rows,
// whose parents do not exist: no state in a sample makes a listing read one.

const prefix = `__contract:${randomUUID()}:`;
const AT = new Date('2026-01-01T00:00:00.000Z');
const id = (): string => new ObjectId().toHexString();

const formatFile = { s3Key: prefix, fileName: 'a.bin', mimeType: 'application/octet-stream' };
const imageFile = { ...formatFile, s3Url: prefix, s3Bucket: 'bucket', fileSize: 10 };

const SAMPLES: { [M in ContractModel]: SeedRow<M> } = {
  artist: {
    firstName: prefix,
    surname: 'shape',
    slug: `${prefix}artist`,
    featuredArtistId: id(),
    createdBy: id(),
    bio: null,
    imageLinksAddedCount: 3,
    links: { websites: [{ url: prefix }], social: [], contact: [] },
  },
  artistBioImage: { artistId: id(), url: prefix, width: 10, faceScore: 99 },
  artistBioLink: { artistId: id(), url: prefix, label: 'shape' },
  artistMember: { artistId: id(), memberId: id() },
  artistRelease: { artistId: id(), releaseId: id() },
  bannedIdentity: { userId: id(), email: prefix, bannedByAdminId: id() },
  boardAttachment: {
    authorId: id(),
    messageId: id(),
    kind: 'AUDIO',
    fileName: 'a.mp3',
    uploadKey: prefix,
    uploadBytes: 2048,
    uploadType: 'audio/mpeg',
  },
  boardMember: { userId: id(), removedBy: id(), attachAllowedBy: id(), attachExemptBy: id() },
  boardMessage: {
    topicId: id(),
    authorId: id(),
    parentId: id(),
    decidedBy: id(),
    bodyHtml: prefix,
    bodyText: prefix,
  },
  boardTopic: {
    creatorId: id(),
    title: prefix,
    description: '',
    accent: 'yellow',
    tags: ['one'],
  },
  boardVote: { messageId: id(), topicId: id(), userId: id(), value: -1 },
  downloadEvent: { userId: id(), releaseId: id(), formatType: 'FLAC', success: true },
  featuredArtist: { displayName: prefix, digitalFormatId: id(), releaseId: id() },
  image: { releaseId: id(), urlId: id(), src: prefix },
  playlist: { ownerId: id(), title: prefix, coverImages: [prefix] },
  playlistItem: {
    playlistId: id(),
    itemType: 'track',
    trackFileId: id(),
    releaseId: id(),
    videoId: id(),
    title: prefix,
    artistName: prefix,
    sortOrder: 1,
  },
  producer: { name: prefix, createdBy: id() },
  release: {
    title: `${prefix}release`,
    releasedOn: AT,
    coverArt: prefix,
    tagId: id(),
    formats: ['DIGITAL'],
    suggestedPrice: 500,
  },
  releaseDigitalFormat: {
    releaseId: id(),
    formatType: 'FLAC',
    fileSize: BigInt(10),
    totalFileSize: BigInt(10),
  },
  releaseDigitalFormatFile: {
    formatId: id(),
    trackNumber: 1,
    ...formatFile,
    fileSize: BigInt(10),
  },
  releaseDownload: { userId: id(), releaseId: id(), lastDownloadedAt: AT },
  releasePurchase: {
    userId: id(),
    releaseId: id(),
    amountPaid: 500,
    stripePaymentIntentId: prefix,
    stripeSessionId: prefix,
  },
  releaseUrl: { releaseId: id(), urlId: id() },
  tour: { title: prefix, createdBy: id(), updatedBy: id() },
  tourDate: { tourId: id(), venueId: id(), startDate: AT, showStartTime: AT, utcOffset: -420 },
  tourDateHeadliner: { tourDateId: id(), artistId: id() },
  tourDateImage: { tourDateId: id(), uploadedBy: id(), ...imageFile },
  tourImage: { tourId: id(), uploadedBy: id(), ...imageFile },
  url: { artistId: id(), releaseId: id(), platform: 'BANDCAMP', url: prefix },
  user: { email: `${prefix}@example.com`, username: prefix },
  userDownloadQuota: { userId: id(), visitorId: prefix, uniqueReleaseIds: [id()] },
  venue: { name: prefix, city: 'Oakland', capacity: 100, createdBy: id(), updatedBy: id() },
  video: {
    title: prefix,
    artist: prefix,
    category: 'MUSIC',
    ...formatFile,
    fileSize: BigInt(10),
    frameRate: 30,
    createdBy: id(),
    updatedBy: id(),
  },
  videoArtist: { videoId: id(), artistId: id() },
};

// Safe: `SAMPLES` is typed to have exactly the models as its keys.
const MODELS = Object.keys(SAMPLES) as ContractModel[];

/** A stored value's BSON type beside the value, so int32 5 and int64 5 differ. */
const describeValue = (value: unknown): string => {
  const type =
    typeof value === 'object' && value !== null && '_bsontype' in value
      ? String(value._bsontype)
      : typeof value;
  return `${type} ${JSON.stringify(value)}`;
};

/** What a document holds, field by field. Moments of the write itself differ, so only their type is kept. */
const describeDocument = (
  model: ContractModel,
  document: Document | null
): Record<string, string> => {
  const { timestamps } = shapeOf(model);
  return Object.fromEntries(
    Object.entries(document ?? {})
      .filter(([field]) => field !== '_id')
      .map(([field, value]) => [
        field,
        timestamps?.includes(field) && value instanceof Date
          ? 'the moment of the write'
          : describeValue(value),
      ])
  );
};

/** Store a model's sample, read the document, and take it out again. */
const storedBy = async <M extends ContractModel>(
  model: M,
  store: (model: M, row: SeedRow<M>) => Promise<string>
): Promise<Record<string, string>> => {
  const rowId = await store(model, Reflect.get(SAMPLES, model));
  try {
    return describeDocument(model, await readDocument(model, rowId));
  } finally {
    await deleteRows<ContractModel>(model, { id: rowId });
  }
};

describe('a seeded row (Docker Mongo contract)', () => {
  it.each(MODELS)('is stored as the library stores it: %s', async (model) => {
    const byLibrary = await storedBy(model, createThroughLibrary);
    const byDriver = await storedBy(model, insertRow);

    expect(byDriver).toEqual(byLibrary);
  });

  // The documents cannot show this one: a byte count and any other integer are
  // stored alike, and differ only in how they are read.
  it.each(MODELS)('is read with its byte counts as bigints: %s', (model) => {
    const given = Object.entries(Reflect.get(SAMPLES, model))
      .filter(([, value]) => typeof value === 'bigint')
      .map(([field]) => field);

    expect([...(shapeOf(model).bigints ?? [])].sort()).toEqual(given.sort());
  });
});
