/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { deleteRows, insertRow } from './contract-database';

import type { SeedRow } from './documents';
import type { ContractModel } from './stored-rows';

const AT = new Date('2026-01-01T00:00:00.000Z');
const id = (): string => new ObjectId().toHexString();

const fileOf = (label: string): Record<'s3Key' | 'fileName' | 'mimeType', string> => ({
  s3Key: label,
  fileName: 'a.bin',
  mimeType: 'application/octet-stream',
});
const imageFileOf = (
  label: string
): ReturnType<typeof fileOf> & { s3Url: string; s3Bucket: string; fileSize: number } => ({
  ...fileOf(label),
  s3Url: label,
  s3Bucket: 'bucket',
  fileSize: 10,
});

/**
 * One row of every model, its texts made from `label`. Every id field is
 * named, so one missing from a model's `objectIds` fails
 * `stored-shape.contract.spec.ts`.
 *
 * The parents named do not exist, and a listing that loads one fails on such a
 * row. None that a contract spec calls reaches a sample as it is. Seed a row
 * with real parents before giving it a state an unscoped listing looks for,
 * such as a board member who was removed.
 */
const samplesNamed = (label: string): { [M in ContractModel]: SeedRow<M> } => ({
  abuseReport: { reportedUserId: id(), reporterId: id() },
  account: { userId: id(), providerId: 'google', accountId: label },
  artist: {
    firstName: label,
    surname: 'shape',
    slug: `${label}artist`,
    featuredArtistId: id(),
    createdBy: id(),
    bio: null,
    imageLinksAddedCount: 3,
    links: { websites: [{ url: label }], social: [], contact: [] },
  },
  artistBioImage: { artistId: id(), url: label, width: 10, faceScore: 99 },
  artistBioLink: { artistId: id(), url: label, label: 'shape' },
  artistFeaturedArtist: { artistId: id(), featuredArtistId: id() },
  artistLabel: { artistId: id(), labelId: id() },
  artistMember: { artistId: id(), memberId: id() },
  artistRelease: { artistId: id(), releaseId: id() },
  artistUrl: { artistId: id(), platform: 'BANDCAMP', url: label },
  authenticator: {
    credentialID: label,
    userId: id(),
    providerAccountId: label,
    credentialPublicKey: 'key',
    counter: 1,
    credentialDeviceType: 'singleDevice',
    credentialBackedUp: false,
  },
  bannedIdentity: { userId: id(), email: label, bannedByAdminId: id() },
  bannerNotification: { slotNumber: 1, addedById: id(), repostedFromId: id(), content: label },
  boardAttachment: {
    authorId: id(),
    messageId: id(),
    kind: 'AUDIO',
    fileName: 'a.mp3',
    uploadKey: label,
    uploadBytes: 2048,
    uploadType: 'audio/mpeg',
  },
  boardMember: { userId: id(), removedBy: id(), attachAllowedBy: id(), attachExemptBy: id() },
  boardMessage: {
    topicId: id(),
    authorId: id(),
    parentId: id(),
    decidedBy: id(),
    bodyHtml: label,
    bodyText: label,
  },
  boardTopic: {
    creatorId: id(),
    title: label,
    description: '',
    accent: 'yellow',
    tags: ['one'],
  },
  boardVote: { messageId: id(), topicId: id(), userId: id(), value: -1 },
  downloadEvent: { userId: id(), releaseId: id(), formatType: 'FLAC', success: true },
  featuredArtist: { displayName: label, digitalFormatId: id(), releaseId: id() },
  image: { releaseId: id(), urlId: id(), src: label },
  label: { name: label },
  playlist: { ownerId: id(), title: label, coverImages: [label] },
  playlistItem: {
    playlistId: id(),
    itemType: 'track',
    trackFileId: id(),
    releaseId: id(),
    videoId: id(),
    title: label,
    artistName: label,
    sortOrder: 1,
  },
  producer: { name: label, createdBy: id() },
  release: {
    title: `${label}release`,
    releasedOn: AT,
    coverArt: label,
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
    ...fileOf(label),
    fileSize: BigInt(10),
  },
  releaseDownload: { userId: id(), releaseId: id(), lastDownloadedAt: AT },
  releasePurchase: {
    userId: id(),
    releaseId: id(),
    amountPaid: 500,
    stripePaymentIntentId: label,
    stripeSessionId: label,
  },
  releaseUrl: { releaseId: id(), urlId: id() },
  session: { token: label, userId: id(), expiresAt: AT, impersonatedBy: label },
  siteSettings: { key: label, value: '8' },
  smsBlast: {
    message: label,
    sentById: id(),
    sentByEmail: label,
    recipientCount: 2,
    sentCount: 1,
    failedCount: 1,
  },
  tag: { name: label },
  tour: { title: label, createdBy: id(), updatedBy: id() },
  tourDate: { tourId: id(), venueId: id(), startDate: AT, showStartTime: AT, utcOffset: -420 },
  tourDateHeadliner: { tourDateId: id(), artistId: id() },
  tourDateImage: { tourDateId: id(), uploadedBy: id(), ...imageFileOf(label) },
  tourImage: { tourId: id(), uploadedBy: id(), ...imageFileOf(label) },
  url: { artistId: id(), releaseId: id(), platform: 'BANDCAMP', url: label },
  user: { email: `${label}@example.com`, username: label },
  userDownloadQuota: { userId: id(), visitorId: label, uniqueReleaseIds: [id()] },
  venue: { name: label, city: 'Oakland', capacity: 100, createdBy: id(), updatedBy: id() },
  video: {
    title: label,
    artist: label,
    category: 'MUSIC',
    ...fileOf(label),
    fileSize: BigInt(10),
    frameRate: 30,
    createdBy: id(),
    updatedBy: id(),
  },
  videoArtist: { videoId: id(), artistId: id() },
  videoEnrichmentSuggestion: {
    videoId: id(),
    artistId: id(),
    field: 'bornOn',
    value: '1980-01-01',
    confidence: 'high',
    sources: [label],
    appliedBy: id(),
  },
  videoProducer: { videoId: id(), producerId: id() },
  visitorIdentity: { visitorId: label, fingerprintHash: label },
});

/**
 * A row of a model to seed where a spec cares that there is one, and not what
 * it holds. Each call names parents of its own.
 *
 * @param label - A text unique to the spec, which its clean-up can match.
 */
export const sampleRow = <M extends ContractModel>(model: M, label: string): SeedRow<M> =>
  Reflect.get(samplesNamed(label), model);

interface SampleSeeder {
  /** Store a sample row with the named fields set, and answer its id. */
  seed: <M extends ContractModel>(model: M, fields?: Partial<SeedRow<M>>) => Promise<string>;
  /** Delete every row stored so far, the last one first. */
  removeSeeded: () => Promise<void>;
}

/**
 * Stores sample rows for a spec, and takes them out again in its `afterAll`.
 *
 * @param prefix - The spec's own. Every row gets a text of its own after it,
 *   so no two collide on a unique index.
 */
export const sampleSeeder = (prefix: string): SampleSeeder => {
  const removals: Array<() => Promise<void>> = [];
  return {
    seed: async (model, fields) => {
      const rowId = await insertRow(model, {
        ...sampleRow(model, `${prefix}${randomUUID()}`),
        ...fields,
      });
      removals.unshift(() => deleteRows<ContractModel>(model, { id: rowId }));
      return rowId;
    },
    removeSeeded: async () => {
      for (const remove of removals) {
        await remove();
      }
    },
  };
};
