/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ContractModel, StoredRows } from './stored-rows';

/** How a model's fields are stored, where its row type does not say. */
interface StoredShape<M extends ContractModel> {
  /** Fields stored as an ObjectId. An id a model keeps as text is not listed. */
  objectIds: ReadonlyArray<keyof StoredRows[M]>;
  /** The field an application-given text id goes by. Every other model's id is an ObjectId. */
  textId?: keyof StoredRows[M];
  /** Fields stamped with the moment of the write when a row does not name them. */
  timestamps?: ReadonlyArray<keyof StoredRows[M]>;
  /** What is stored for a field a row does not name. Every other one stays absent, lists included. */
  defaults?: Partial<StoredRows[M]>;
  /** Number fields stored as a double. Every other number is a 64-bit integer. */
  doubles?: ReadonlyArray<keyof StoredRows[M]>;
  /** 64-bit integers the application reads as a `bigint`. */
  bigints?: ReadonlyArray<keyof StoredRows[M]>;
}

const CREATED = ['createdAt'] as const;
const CREATED_AND_UPDATED = ['createdAt', 'updatedAt'] as const;
const AUTHORED_BY = ['createdBy', 'updatedBy'] as const;
const IMAGE_FILE = { timestamps: CREATED, defaults: { displayOrder: 0 } } as const;

/**
 * The document shape each model is stored in, as the application's own writes
 * leave it. `stored-shape.contract.spec.ts` holds this table to a real write.
 */
export const STORED_SHAPES = {
  abuseReport: { objectIds: ['reportedUserId', 'reporterId'], timestamps: CREATED },
  account: { objectIds: ['userId'], timestamps: CREATED_AND_UPDATED },
  artist: {
    objectIds: ['featuredArtistId'],
    timestamps: CREATED_AND_UPDATED,
    defaults: { isPseudonymous: false },
  },
  artistBioImage: {
    objectIds: ['artistId'],
    timestamps: CREATED,
    defaults: { isPrimary: false, sortOrder: 0 },
    doubles: ['faceScore'],
  },
  artistBioLink: {
    objectIds: ['artistId'],
    defaults: { sortOrder: 0, reference: true, imageSource: false },
  },
  artistFeaturedArtist: { objectIds: ['artistId', 'featuredArtistId'] },
  artistLabel: { objectIds: ['artistId', 'labelId'] },
  artistMember: { objectIds: ['artistId', 'memberId'] },
  artistRelease: { objectIds: ['artistId', 'releaseId'], defaults: { position: 0 } },
  artistUrl: { objectIds: ['artistId'] },
  authenticator: { objectIds: ['userId'], textId: 'credentialID' },
  bannedIdentity: { objectIds: ['userId', 'bannedByAdminId'], timestamps: ['bannedAt'] },
  bannerNotification: {
    objectIds: ['repostedFromId', 'addedById'],
    timestamps: CREATED_AND_UPDATED,
  },
  boardAttachment: { objectIds: ['authorId', 'messageId'], timestamps: CREATED },
  boardMember: {
    objectIds: ['userId', 'removedBy', 'attachAllowedBy', 'attachExemptBy'],
    timestamps: CREATED_AND_UPDATED,
    defaults: { role: 'MEMBER' },
  },
  boardMessage: {
    objectIds: ['topicId', 'authorId', 'parentId', 'decidedBy'],
    timestamps: CREATED_AND_UPDATED,
    defaults: { hasLink: false, status: 'APPROVED', upCount: 0, downCount: 0, replyCount: 0 },
  },
  boardTopic: {
    objectIds: ['creatorId'],
    timestamps: CREATED_AND_UPDATED,
    defaults: { category: 'GENERAL', replyCount: 0 },
  },
  boardVote: { objectIds: ['messageId', 'topicId', 'userId'], timestamps: CREATED },
  downloadEvent: { objectIds: ['userId', 'releaseId'], timestamps: ['downloadedAt', 'createdAt'] },
  featuredArtist: {
    objectIds: ['digitalFormatId', 'releaseId'],
    timestamps: ['featuredOn', ...CREATED_AND_UPDATED],
    defaults: { position: 0 },
  },
  image: {
    objectIds: ['releaseId', 'urlId'],
    timestamps: CREATED_AND_UPDATED,
    defaults: { sortOrder: 0 },
  },
  label: { objectIds: [], timestamps: CREATED_AND_UPDATED },
  playlist: {
    objectIds: ['ownerId'],
    timestamps: CREATED_AND_UPDATED,
    defaults: { isPublic: false, itemCount: 0, totalDuration: 0 },
  },
  playlistItem: {
    objectIds: ['playlistId', 'trackFileId', 'releaseId', 'videoId'],
    timestamps: ['addedAt', ...CREATED_AND_UPDATED],
    defaults: { duration: 0 },
  },
  producer: { objectIds: ['createdBy'], timestamps: CREATED_AND_UPDATED },
  release: { objectIds: ['tagId'], timestamps: CREATED_AND_UPDATED },
  releaseDigitalFormat: {
    objectIds: ['releaseId'],
    timestamps: ['uploadedAt', ...CREATED_AND_UPDATED],
    defaults: { trackCount: 0 },
    bigints: ['fileSize', 'totalFileSize'],
  },
  releaseDigitalFormatFile: {
    objectIds: ['formatId'],
    timestamps: ['uploadedAt', ...CREATED_AND_UPDATED],
    bigints: ['fileSize'],
  },
  releaseDownload: { objectIds: ['userId', 'releaseId'], defaults: { downloadCount: 0 } },
  releasePurchase: {
    objectIds: ['userId', 'releaseId'],
    timestamps: ['purchasedAt'],
    defaults: { currency: 'usd' },
  },
  releaseUrl: { objectIds: ['releaseId', 'urlId'] },
  session: { objectIds: ['userId'], timestamps: CREATED_AND_UPDATED },
  siteSettings: { objectIds: [], timestamps: ['updatedAt'] },
  smsBlast: { objectIds: ['sentById'], timestamps: CREATED },
  tag: { objectIds: [], timestamps: CREATED_AND_UPDATED },
  tour: { objectIds: AUTHORED_BY, timestamps: CREATED_AND_UPDATED },
  tourDate: { objectIds: ['tourId', 'venueId'], timestamps: CREATED_AND_UPDATED },
  tourDateHeadliner: {
    objectIds: ['tourDateId', 'artistId'],
    timestamps: CREATED,
    defaults: { sortOrder: 0 },
  },
  tourDateImage: { objectIds: ['tourDateId', 'uploadedBy'], ...IMAGE_FILE },
  tourImage: { objectIds: ['tourId', 'uploadedBy'], ...IMAGE_FILE },
  url: { objectIds: ['artistId', 'releaseId'] },
  user: {
    objectIds: [],
    timestamps: CREATED_AND_UPDATED,
    defaults: {
      emailVerified: false,
      termsAndConditions: false,
      role: 'user',
      banned: false,
      allowSmsNotifications: false,
      allowEmailNotifications: false,
    },
  },
  userDownloadQuota: { objectIds: ['userId'], timestamps: CREATED_AND_UPDATED },
  venue: { objectIds: AUTHORED_BY, timestamps: CREATED_AND_UPDATED },
  video: {
    objectIds: AUTHORED_BY,
    timestamps: CREATED_AND_UPDATED,
    doubles: ['frameRate'],
    bigints: ['fileSize'],
  },
  videoArtist: {
    objectIds: ['videoId', 'artistId'],
    defaults: { role: 'PRIMARY', sortOrder: 0 },
  },
  videoEnrichmentSuggestion: {
    objectIds: ['videoId', 'artistId', 'appliedBy'],
    timestamps: CREATED,
    defaults: { status: 'pending' },
  },
  videoProducer: { objectIds: ['videoId', 'producerId'], defaults: { sortOrder: 0 } },
  visitorIdentity: {
    objectIds: [],
    timestamps: ['firstSeenAt', 'lastSeenAt', ...CREATED_AND_UPDATED],
  },
} as const satisfies { [M in ContractModel]: StoredShape<M> };
