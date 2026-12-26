/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReleaseDetail } from '@/hooks/queries/use-release-query';

/**
 * The admin release the edit form loads (`useReleaseDetailQuery`), for form
 * specs: an unpublished digital release with no artists, images or formats.
 * Pass the fields a case is about.
 */
export const releaseDetail = (fields: Partial<ReleaseDetail> = {}): ReleaseDetail => ({
  id: '507f1f77bcf86cd799439011',
  title: 'My Release',
  labels: [],
  releasedOn: new Date('2024-01-01T00:00:00.000Z'),
  catalogNumber: null,
  coverArt: 'https://cdn.example.com/cover.jpg',
  description: null,
  downloadUrls: [],
  formats: ['DIGITAL'],
  extendedData: [],
  notes: [],
  executiveProducedBy: [],
  coProducedBy: [],
  masteredBy: [],
  mixedBy: [],
  recordedBy: [],
  artBy: [],
  designBy: [],
  photographyBy: [],
  linerNotesBy: [],
  imageTypes: [],
  variants: [],
  createdAt: new Date('2024-01-01T00:00:00.000Z'),
  updatedAt: new Date('2024-01-01T00:00:00.000Z'),
  deletedOn: null,
  publishedAt: null,
  featuredOn: null,
  featuredUntil: null,
  featuredDescription: null,
  tagId: null,
  suggestedPrice: null,
  images: [],
  artistReleases: [],
  digitalFormats: [],
  releaseUrls: [],
  ...fields,
});
