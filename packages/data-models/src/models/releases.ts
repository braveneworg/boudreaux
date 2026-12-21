/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { FORMATS, PLATFORMS } from '../enums';
import { list, listOf, oneOf, optional, required, stampedNow, withDefault } from '../fields';
import { CREATED_AND_UPDATED, Int64, Mixed, ObjectId, defineModel, index, unique } from '../kit';

export const release = defineModel(
  'Release',
  'releases',
  {
    title: required(String),
    labels: list(String),
    releasedOn: required(Date),
    catalogNumber: optional(String),
    coverArt: required(String),
    description: optional(String),
    downloadUrls: list(String),
    formats: listOf(FORMATS),
    extendedData: list(Mixed),
    notes: list(String),
    executiveProducedBy: list(String),
    coProducedBy: list(String),
    masteredBy: list(String),
    mixedBy: list(String),
    recordedBy: list(String),
    artBy: list(String),
    designBy: list(String),
    photographyBy: list(String),
    linerNotesBy: list(String),
    imageTypes: list(String),
    variants: list(String),
    createdAt: stampedNow,
    updatedAt: stampedNow,
    deletedOn: optional(Date),
    publishedAt: optional(Date),
    featuredOn: optional(Date),
    featuredUntil: optional(Date),
    featuredDescription: optional(String),
    tagId: optional(ObjectId),
    suggestedPrice: optional(Int64),
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [
      unique({ title: 1 }),
      index({ releasedOn: 1 }),
      index({ featuredOn: 1 }),
      index({ featuredUntil: 1 }),
      index({ deletedOn: 1 }),
      index({ publishedAt: 1 }),
    ],
  }
);

export const image = defineModel(
  'Image',
  'images',
  {
    caption: optional(String),
    releaseId: optional(ObjectId),
    createdAt: stampedNow,
    updatedAt: stampedNow,
    src: optional(String),
    altText: optional(String),
    sortOrder: withDefault(Int64, 0),
    urlId: optional(ObjectId),
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [index({ releaseId: 1 }), index({ urlId: 1 }), index({ sortOrder: 1 })],
  }
);

/** A link on a platform, belonging to an artist or a release. */
export const url = defineModel(
  'Url',
  'urls',
  {
    artistId: optional(ObjectId),
    releaseId: optional(ObjectId),
    platform: oneOf(PLATFORMS),
    url: required(String),
  },
  { indexes: [index({ artistId: 1 }), index({ platform: 1 })] }
);

export const releaseUrl = defineModel(
  'ReleaseUrl',
  'releaseUrls',
  { releaseId: required(ObjectId), urlId: required(ObjectId) },
  { indexes: [index({ releaseId: 1 })] }
);

export const tag = defineModel(
  'Tag',
  'tags',
  { name: required(String), createdAt: stampedNow, updatedAt: stampedNow },
  { timestamps: CREATED_AND_UPDATED, indexes: [unique({ name: 1 })] }
);

export const genre = defineModel(
  'Genre',
  'genres',
  { name: required(String), createdAt: stampedNow, updatedAt: stampedNow },
  { timestamps: CREATED_AND_UPDATED, indexes: [unique({ name: 1 })] }
);

export const instrument = defineModel(
  'Instrument',
  'instruments',
  { name: required(String), createdAt: stampedNow, updatedAt: stampedNow },
  { timestamps: CREATED_AND_UPDATED, indexes: [unique({ name: 1 })] }
);

export const variants = defineModel(
  'Variants',
  'variants',
  { description: required(String), createdAt: stampedNow, updatedAt: stampedNow },
  { timestamps: CREATED_AND_UPDATED, indexes: [unique({ description: 1 })] }
);
