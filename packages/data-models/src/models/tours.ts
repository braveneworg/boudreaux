/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { optional, required, stampedNow, withDefault } from '../fields';
import { CREATED, CREATED_AND_UPDATED, Int64, ObjectId, defineModel, index } from '../kit';

export const tour = defineModel(
  'Tour',
  'tours',
  {
    title: required(String),
    subtitle: optional(String),
    subtitle2: optional(String),
    description: optional(String),
    notes: optional(String),
    createdAt: stampedNow,
    updatedAt: stampedNow,
    createdBy: optional(ObjectId),
    updatedBy: optional(ObjectId),
  },
  { timestamps: CREATED_AND_UPDATED, indexes: [index({ createdAt: 1 })] }
);

export const tourDate = defineModel(
  'TourDate',
  'tourDates',
  {
    tourId: required(ObjectId),
    startDate: required(Date),
    endDate: optional(Date),
    showStartTime: required(Date),
    showEndTime: optional(Date),
    doorsOpenAt: optional(Date),
    venueId: required(ObjectId),
    timeZone: optional(String),
    utcOffset: optional(Int64),
    ticketsUrl: optional(String),
    ticketIconUrl: optional(String),
    ticketPrices: optional(String),
    notes: optional(String),
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [index({ tourId: 1 }), index({ startDate: -1 }), index({ venueId: 1 })],
  }
);

export const venue = defineModel(
  'Venue',
  'venues',
  {
    name: required(String),
    address: optional(String),
    city: required(String),
    state: optional(String),
    postalCode: optional(String),
    country: optional(String),
    capacity: optional(Int64),
    notes: optional(String),
    timeZone: optional(String),
    createdAt: stampedNow,
    updatedAt: stampedNow,
    createdBy: optional(ObjectId),
    updatedBy: optional(ObjectId),
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [index({ name: 1 }), index({ city: 1, state: 1 }), index({ createdAt: 1 })],
  }
);

export const tourDateHeadliner = defineModel(
  'TourDateHeadliner',
  'tourDateHeadliners',
  {
    tourDateId: required(ObjectId),
    artistId: optional(ObjectId),
    sortOrder: withDefault(Int64, 0),
    setTime: optional(Date),
    createdAt: stampedNow,
  },
  { timestamps: CREATED, indexes: [index({ tourDateId: 1 }), index({ artistId: 1 })] }
);

/** The fields of an image file stored in S3, shared by a tour's and a tour date's. */
const imageFile = {
  s3Key: required(String),
  s3Url: required(String),
  s3Bucket: required(String),
  fileName: required(String),
  fileSize: required(Int64),
  mimeType: required(String),
  displayOrder: withDefault(Int64, 0),
  altText: optional(String),
  createdAt: stampedNow,
  uploadedBy: optional(ObjectId),
} as const;

export const tourImage = defineModel(
  'TourImage',
  'tourImages',
  { tourId: required(ObjectId), ...imageFile },
  { timestamps: CREATED, indexes: [index({ tourId: 1 }), index({ displayOrder: 1 })] }
);

export const tourDateImage = defineModel(
  'TourDateImage',
  'tourDateImages',
  { tourDateId: required(ObjectId), ...imageFile },
  { timestamps: CREATED, indexes: [index({ tourDateId: 1 }), index({ displayOrder: 1 })] }
);
