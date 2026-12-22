/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { list, optional, required, stampedNow, withDefault } from '../fields';
import {
  CREATED,
  CREATED_AND_UPDATED,
  Int64,
  ObjectId,
  UPDATED,
  defineModel,
  index,
  unique,
} from '../kit';

export const bannerNotification = defineModel(
  'BannerNotification',
  'bannerNotifications',
  {
    slotNumber: required(Int64),
    content: optional(String),
    textColor: optional(String),
    backgroundColor: optional(String),
    displayFrom: optional(Date),
    displayUntil: optional(Date),
    repostedFromId: optional(ObjectId),
    addedById: required(ObjectId),
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [
      unique({ slotNumber: 1 }),
      index({ addedById: 1 }),
      index({ displayFrom: 1 }),
      index({ displayUntil: 1 }),
    ],
  }
);

export const siteSettings = defineModel(
  'SiteSettings',
  'siteSettings',
  { key: required(String), value: required(String), updatedAt: stampedNow },
  { timestamps: UPDATED, indexes: [unique({ key: 1 })] }
);

/** A report about a user. The reporter is kept for rate limits and never shown. */
export const abuseReport = defineModel(
  'AbuseReport',
  'abuseReports',
  {
    reportedUserId: required(ObjectId),
    reporterId: required(ObjectId),
    reporterFingerprint: optional(String),
    createdAt: stampedNow,
  },
  {
    timestamps: CREATED,
    indexes: [
      index({ reporterId: 1, reportedUserId: 1, createdAt: 1 }),
      index({ reportedUserId: 1, createdAt: 1 }),
      index({ createdAt: 1 }),
    ],
  }
);

/** A ban, read by the check at sign-in; `email` is stored lowercased. */
export const bannedIdentity = defineModel(
  'BannedIdentity',
  'bannedIdentities',
  {
    userId: optional(ObjectId),
    email: required(String),
    fingerprintHash: optional(String),
    bannedByAdminId: required(ObjectId),
    bannedAt: stampedNow,
    unbannedAt: optional(Date),
    reason: optional(String),
  },
  { indexes: [index({ email: 1 }), index({ fingerprintHash: 1 }), index({ userId: 1 })] }
);

/** An SMS blast as sent. The sender is copied in, not related, so the record outlives them. */
export const smsBlast = defineModel(
  'SmsBlast',
  'smsBlasts',
  {
    message: required(String),
    sentById: required(ObjectId),
    sentByEmail: required(String),
    recipientCount: required(Int64),
    sentCount: required(Int64),
    failedCount: required(Int64),
    createdAt: stampedNow,
  },
  { timestamps: CREATED, indexes: [index({ createdAt: -1 })] }
);

/** A playlist; `itemCount` and `totalDuration` are kept in step by the item writes. */
export const playlist = defineModel(
  'Playlist',
  'playlists',
  {
    ownerId: required(ObjectId),
    title: required(String),
    isPublic: withDefault(Boolean, false),
    coverImages: list(String),
    itemCount: withDefault(Int64, 0),
    totalDuration: withDefault(Int64, 0),
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [
      unique({ ownerId: 1, title: 1 }),
      index({ ownerId: 1, updatedAt: -1 }),
      index({ isPublic: 1 }),
    ],
  }
);

/** A track or video in a playlist, its title and artist copied in when added. */
export const playlistItem = defineModel(
  'PlaylistItem',
  'playlistItems',
  {
    playlistId: required(ObjectId),
    itemType: required(String),
    trackFileId: optional(ObjectId),
    releaseId: optional(ObjectId),
    videoId: optional(ObjectId),
    title: required(String),
    artistName: required(String),
    duration: withDefault(Int64, 0),
    sortOrder: required(Int64),
    addedAt: stampedNow,
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [
      index({ playlistId: 1, sortOrder: 1 }),
      index({ trackFileId: 1 }),
      index({ videoId: 1 }),
      index({ releaseId: 1 }),
    ],
  }
);
