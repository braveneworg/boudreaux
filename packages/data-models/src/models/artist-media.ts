/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { optional, optionalWithDefault, required, stampedNow, withDefault } from '../fields';
import { CREATED, Double, Int64, ObjectId, defineModel, index, unique } from '../kit';

/**
 * An image found for an artist, re-hosted on the CDN. `isPrimary` is the
 * vision pass's suggestion, `displayOrder` the admin's choice, and `origin`
 * who owns it: generated, custom or linked (absent reads as generated).
 */
export const artistBioImage = defineModel(
  'ArtistBioImage',
  'artistBioImages',
  {
    artistId: required(ObjectId),
    url: required(String),
    thumbnailUrl: optional(String),
    title: optional(String),
    attribution: optional(String),
    license: optional(String),
    licenseUrl: optional(String),
    sourceUrl: optional(String),
    originalUrl: optional(String),
    width: optional(Int64),
    height: optional(Int64),
    isPrimary: withDefault(Boolean, false),
    kind: optional(String),
    alt: optional(String),
    hasFace: optional(Boolean),
    faceScore: optional(Double),
    contentHash: optional(String),
    perceptualHash: optional(String),
    origin: optional(String),
    sortOrder: withDefault(Int64, 0),
    displayOrder: optional(Int64),
    createdAt: stampedNow,
  },
  { timestamps: CREATED, indexes: [index({ artistId: 1 }), index({ sortOrder: 1 })] }
);

/**
 * A link found for an artist, or added by an admin. One row per URL; the
 * roles it plays read as reference-only when absent.
 */
export const artistBioLink = defineModel(
  'ArtistBioLink',
  'artistBioLinks',
  {
    artistId: required(ObjectId),
    label: required(String),
    url: required(String),
    kind: optional(String),
    origin: optional(String),
    sortOrder: withDefault(Int64, 0),
    reference: optionalWithDefault(Boolean, true),
    imageSource: optionalWithDefault(Boolean, false),
  },
  { indexes: [unique({ artistId: 1, url: 1 }), index({ sortOrder: 1 })] }
);
