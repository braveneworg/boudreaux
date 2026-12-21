/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { list, optional, required, stampedNow, withDefault } from '../fields';
import {
  BigInt64,
  CREATED,
  CREATED_AND_UPDATED,
  Int64,
  ObjectId,
  defineModel,
  index,
  unique,
} from '../kit';

/**
 * One digital format of a release, holding its track files. `formatType` is
 * one of the digital format words, not the release-level `Format`. The
 * single-file fields are the old shape, kept for the documents that have it.
 */
export const releaseDigitalFormat = defineModel(
  'ReleaseDigitalFormat',
  'releaseDigitalFormats',
  {
    releaseId: required(ObjectId),
    formatType: required(String),
    s3Key: optional(String),
    fileName: optional(String),
    fileSize: optional(BigInt64),
    mimeType: optional(String),
    trackCount: withDefault(Int64, 0),
    totalFileSize: optional(BigInt64),
    checksum: optional(String),
    deletedAt: optional(Date),
    uploadedAt: stampedNow,
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [
      unique({ releaseId: 1, formatType: 1 }),
      index({ releaseId: 1 }),
      index({ s3Key: 1 }),
      index({ deletedAt: 1 }),
    ],
  }
);

export const releaseDigitalFormatFile = defineModel(
  'ReleaseDigitalFormatFile',
  'releaseDigitalFormatFiles',
  {
    formatId: required(ObjectId),
    trackNumber: required(Int64),
    title: optional(String),
    duration: optional(Int64),
    s3Key: required(String),
    fileName: required(String),
    fileSize: required(BigInt64),
    mimeType: required(String),
    checksum: optional(String),
    uploadedAt: stampedNow,
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [unique({ formatId: 1, trackNumber: 1 }), index({ formatId: 1 }), index({ s3Key: 1 })],
  }
);

/** A pay-what-you-want purchase; the payment intent is the webhook's idempotency key. */
export const releasePurchase = defineModel(
  'ReleasePurchase',
  'releasePurchases',
  {
    userId: required(ObjectId),
    releaseId: required(ObjectId),
    amountPaid: required(Int64),
    currency: withDefault(String, 'usd'),
    stripePaymentIntentId: required(String),
    stripeSessionId: optional(String),
    confirmationEmailSentAt: optional(Date),
    refundedAt: optional(Date),
    purchasedAt: stampedNow,
  },
  {
    indexes: [
      unique({ stripePaymentIntentId: 1 }),
      unique({ stripeSessionId: 1 }),
      unique({ userId: 1, releaseId: 1 }),
      index({ userId: 1 }),
      index({ releaseId: 1 }),
    ],
  }
);

export const releaseDownload = defineModel(
  'ReleaseDownload',
  'releaseDownloads',
  {
    userId: required(ObjectId),
    releaseId: required(ObjectId),
    downloadCount: withDefault(Int64, 0),
    lastDownloadedAt: optional(Date),
  },
  {
    indexes: [unique({ userId: 1, releaseId: 1 }), index({ userId: 1 }), index({ releaseId: 1 })],
  }
);

/** A free-download quota, for a signed-in user or for a visitor: exactly one of the two is set. */
export const userDownloadQuota = defineModel(
  'UserDownloadQuota',
  'userDownloadQuotas',
  {
    userId: optional(ObjectId),
    visitorId: optional(String),
    uniqueReleaseIds: list(String),
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  { timestamps: CREATED_AND_UPDATED, indexes: [unique({ userId: 1 }), unique({ visitorId: 1 })] }
);

/** A visitor's downloads of one release, counted within the reset window. */
export const guestDownloadCount = defineModel(
  'GuestDownloadCount',
  'guestDownloadCounts',
  {
    visitorId: required(String),
    releaseId: required(ObjectId),
    downloadCount: withDefault(Int64, 0),
    lastDownloadAt: stampedNow,
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [
      unique({ visitorId: 1, releaseId: 1 }),
      index({ visitorId: 1 }),
      index({ releaseId: 1 }),
      index({ lastDownloadAt: 1 }),
    ],
  }
);

/** One download attempt, with the rules it ran under (`mode`, absent on old rows). */
export const downloadEvent = defineModel(
  'DownloadEvent',
  'downloadEvents',
  {
    userId: optional(ObjectId),
    visitorId: optional(String),
    releaseId: required(ObjectId),
    formatType: required(String),
    success: required(Boolean),
    errorCode: optional(String),
    mode: optional(String),
    ipAddress: optional(String),
    userAgent: optional(String),
    downloadedAt: stampedNow,
    createdAt: stampedNow,
  },
  {
    timestamps: CREATED,
    indexes: [
      index({ userId: 1 }),
      index({ visitorId: 1 }),
      index({ releaseId: 1 }),
      index({ downloadedAt: 1 }),
      index({ userId: 1, releaseId: 1 }),
      index({ visitorId: 1, releaseId: 1, downloadedAt: 1 }),
    ],
  }
);

/** A visitor's cookie mapped to a fingerprint, so the download cap survives clearing cookies. */
export const visitorIdentity = defineModel(
  'VisitorIdentity',
  'visitorIdentities',
  {
    visitorId: required(String),
    fingerprintHash: required(String),
    firstSeenAt: stampedNow,
    lastSeenAt: stampedNow,
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [unique({ visitorId: 1 }), index({ fingerprintHash: 1 }), index({ lastSeenAt: 1 })],
  }
);
