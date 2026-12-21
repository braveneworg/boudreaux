/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Fixtures for the tour repositories' specs on the fake models. */

type Fields = Record<string, unknown>;

export const TOUR_ID = '507f1f77bcf86cd799439021';
export const DATE_ID = '507f1f77bcf86cd799439022';
export const VENUE_ID = '507f1f77bcf86cd799439023';
export const HEADLINER_ID = '507f1f77bcf86cd799439024';
export const ARTIST_ID = '507f1f77bcf86cd799439025';
export const IMAGE_ID = '507f1f77bcf86cd799439026';
export const ADMIN_ID = '507f1f77bcf86cd799439027';
export const STAMP = new Date('2026-04-01T00:00:00.000Z');

/** A venue document as `lean()` reads it. */
export const storedVenue = (fields: Fields = {}): Fields => ({
  _id: VENUE_ID,
  name: 'The Grand Theater',
  address: '123 Main Street',
  city: 'Los Angeles',
  state: 'CA',
  postalCode: '90001',
  country: 'USA',
  capacity: 5000,
  notes: null,
  timeZone: null,
  createdAt: STAMP,
  updatedAt: STAMP,
  createdBy: ADMIN_ID,
  updatedBy: null,
  ...fields,
});

const IMAGE_FILE = {
  s3Key: 'media/x/poster.jpg',
  s3Url: 'https://cdn.example.com/media/x/poster.jpg',
  s3Bucket: 'bucket',
  fileName: 'poster.jpg',
  fileSize: 1024,
  mimeType: 'image/jpeg',
};

/** What a caller gives to record an uploaded image, but for its owner. */
export const IMAGE_UPLOAD = { ...IMAGE_FILE, altText: 'Poster', uploadedBy: ADMIN_ID };

/** An image document as `lean()` reads it, of the tour or tour date `owner` names. */
export const storedTourImage = (owner: Fields, fields: Fields = {}): Fields => ({
  _id: IMAGE_ID,
  ...owner,
  ...IMAGE_UPLOAD,
  displayOrder: 0,
  createdAt: STAMP,
  ...fields,
});

/** A tour document as `lean()` reads it. */
export const storedTour = (fields: Fields = {}): Fields => ({
  _id: TOUR_ID,
  title: 'Summer Tour 2026',
  subtitle: 'West Coast Edition',
  subtitle2: null,
  description: 'An incredible summer tour',
  notes: null,
  createdAt: STAMP,
  updatedAt: STAMP,
  createdBy: ADMIN_ID,
  updatedBy: null,
  ...fields,
});

/** A tour date document as `lean()` reads it. */
export const storedTourDate = (fields: Fields = {}): Fields => ({
  _id: DATE_ID,
  tourId: TOUR_ID,
  startDate: new Date('2026-06-01T00:00:00.000Z'),
  endDate: null,
  showStartTime: new Date('2026-06-01T20:00:00.000Z'),
  showEndTime: null,
  doorsOpenAt: null,
  venueId: VENUE_ID,
  timeZone: null,
  utcOffset: null,
  ticketsUrl: null,
  ticketIconUrl: null,
  ticketPrices: null,
  notes: null,
  createdAt: STAMP,
  updatedAt: STAMP,
  ...fields,
});

/** A headliner document as `lean()` reads it. */
export const storedHeadliner = (fields: Fields = {}): Fields => ({
  _id: HEADLINER_ID,
  tourDateId: DATE_ID,
  artistId: ARTIST_ID,
  sortOrder: 0,
  setTime: null,
  createdAt: STAMP,
  ...fields,
});

/** A published artist as the credit projection reads one. */
export const storedArtist = (fields: Fields = {}): Fields => ({
  _id: ARTIST_ID,
  displayName: 'Ceschi',
  slug: 'ceschi',
  publishedOn: STAMP,
  deletedOn: null,
  ...fields,
});

/** The row a stored document reads as: its `_id` named `id`. */
export const rowOf = ({ _id, ...fields }: Fields): Fields => ({ id: _id, ...fields });
