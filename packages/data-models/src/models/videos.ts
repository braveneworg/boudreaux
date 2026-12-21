/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { VIDEO_ARTIST_ROLES, VIDEO_CATEGORIES } from '../enums';
import {
  embedded,
  list,
  oneOf,
  oneOfWithDefault,
  optional,
  required,
  stampedNow,
  withDefault,
} from '../fields';
import {
  BigInt64,
  CREATED,
  CREATED_AND_UPDATED,
  Double,
  Int64,
  Mixed,
  ObjectId,
  defineModel,
  index,
  unique,
} from '../kit';

/** A captured, scored poster frame, kept from the upload. */
const posterCandidate = embedded({
  url: required(String),
  atSeconds: required(Double),
  score: required(Double),
});

/** The technical details the probe reads from the file; all absent until it has run. */
const probed = {
  probedAt: optional(Date),
  probeError: optional(String),
  container: optional(String),
  width: optional(Int64),
  height: optional(Int64),
  videoCodec: optional(String),
  audioCodec: optional(String),
  bitrateKbps: optional(Int64),
  frameRate: optional(Double),
  audioChannels: optional(Int64),
  audioSampleRateHz: optional(Int64),
  colorSpace: optional(String),
  colorPrimaries: optional(String),
  colorTransfer: optional(String),
  sourceCreatedAt: optional(Date),
  encoder: optional(String),
  probeData: optional(Mixed),
} as const;

export const video = defineModel(
  'Video',
  'videos',
  {
    title: required(String),
    artist: required(String),
    category: oneOf(VIDEO_CATEGORIES),
    description: optional(String),
    releasedOn: optional(Date),
    durationSeconds: optional(Int64),
    s3Key: required(String),
    fileName: required(String),
    fileSize: optional(BigInt64),
    mimeType: required(String),
    posterUrl: optional(String),
    posterCandidates: list(posterCandidate),
    publishedAt: optional(Date),
    archivedAt: optional(Date),
    createdBy: optional(ObjectId),
    updatedBy: optional(ObjectId),
    createdAt: stampedNow,
    updatedAt: stampedNow,
    ...probed,
    enrichmentStatus: optional(String),
    enrichmentError: optional(String),
    enrichmentStartedAt: optional(Date),
    enrichmentJobToken: optional(String),
    enrichmentProgress: optional(Mixed),
    enrichedAt: optional(Date),
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [index({ releasedOn: 1 }), index({ publishedAt: 1 }), index({ archivedAt: 1 })],
  }
);

export const videoArtist = defineModel(
  'VideoArtist',
  'videoArtists',
  {
    videoId: required(ObjectId),
    artistId: required(ObjectId),
    role: oneOfWithDefault(VIDEO_ARTIST_ROLES, 'PRIMARY'),
    sortOrder: withDefault(Int64, 0),
  },
  {
    indexes: [unique({ videoId: 1, artistId: 1 }), index({ videoId: 1 }), index({ artistId: 1 })],
  }
);

export const producer = defineModel(
  'Producer',
  'producers',
  {
    name: required(String),
    createdBy: optional(ObjectId),
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  { timestamps: CREATED_AND_UPDATED, indexes: [unique({ name: 1 })] }
);

export const videoProducer = defineModel(
  'VideoProducer',
  'videoProducers',
  { videoId: required(ObjectId), producerId: required(ObjectId), sortOrder: withDefault(Int64, 0) },
  {
    indexes: [
      unique({ videoId: 1, producerId: 1 }),
      index({ videoId: 1 }),
      index({ producerId: 1 }),
    ],
  }
);

/** One fact found on the web about a video, for an admin to apply or dismiss. */
export const videoEnrichmentSuggestion = defineModel(
  'VideoEnrichmentSuggestion',
  'videoEnrichmentSuggestions',
  {
    videoId: required(ObjectId),
    artistId: optional(ObjectId),
    field: required(String),
    value: required(String),
    confidence: required(String),
    sources: required(Mixed),
    note: optional(String),
    status: withDefault(String, 'pending'),
    appliedAt: optional(Date),
    appliedBy: optional(ObjectId),
    createdAt: stampedNow,
  },
  { timestamps: CREATED, indexes: [index({ videoId: 1, status: 1 }), index({ artistId: 1 })] }
);
