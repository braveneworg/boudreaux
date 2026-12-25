/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import { artistAdminReads } from './_internal/artist-admin-reads';
import { replaceBioContent } from './_internal/artist-bio-content';
import { artistJobs } from './_internal/artist-jobs';
import * as artistListings from './_internal/artist-listings';
import { findPublishedBySlugWithReleases } from './_internal/artist-page-read';
import { artistWrites } from './_internal/artist-writes';
import { repository } from './_internal/repository';

export type { ArtistCountFilters, ArtistNameKeys } from './_internal/artist-admin-reads';
export type { BioGenerationStateRecord, ImageLinksJobStateRecord } from './_internal/artist-jobs';
export type { ArtistPublisher } from './_internal/artist-writes';

/**
 * Data-access layer for the Artist and ArtistRelease models, on Mongoose
 * (ADR-0036). Each group of methods lives in its own `_internal/` module;
 * every one returns hand-written domain types, and failures surface as
 * vendor-neutral `DataError`s. They are translated here, at the repository's
 * edge (ADR-0037): the artist modules behind it wrap no query, and neither
 * do the job writes they share with the video and board attachment
 * repositories. `runTransaction`, which they share with the one repository
 * not yet declared, still translates its own failures until that
 * repository is declared.
 */
export const ArtistRepository = repository({
  // The public artist listings; see `_internal/artist-listings.ts`.
  listListed: artistListings.listListed,
  searchPublished: artistListings.searchPublished,
  searchForHomeNav: artistListings.searchForHomeNav,

  // The public artist page's read; see `_internal/artist-page-read.ts`.
  findPublishedBySlugWithReleases,

  // The bio regeneration's write; see `_internal/artist-bio-content.ts`.
  replaceBioContent,

  // The admin's and the find-or-create flow's writes; see `_internal/artist-writes.ts`.
  create: artistWrites.create,
  createWithSelect: artistWrites.createWithSelect,
  update: artistWrites.update,
  delete: artistWrites.delete,

  // The admin's reads and the lookups by id and name; see `_internal/artist-admin-reads.ts`.
  listVocabularySource: artistAdminReads.listVocabularySource,
  findById: artistAdminReads.findById,
  findMany: artistAdminReads.findMany,
  count: artistAdminReads.count,
  existsById: artistAdminReads.existsById,
  findNameById: artistAdminReads.findNameById,
  findByNameKeys: artistAdminReads.findByNameKeys,

  // An artist's two async jobs; see `_internal/artist-jobs.ts`.
  setBioStatus: artistJobs.setBioStatus,
  setBioProgress: artistJobs.setBioProgress,
  setBioJobToken: artistJobs.setBioJobToken,
  beginBioRun: artistJobs.beginBioRun,
  claimBioJobToken: artistJobs.claimBioJobToken,
  setImageLinksStatus: artistJobs.setImageLinksStatus,
  setImageLinksJobToken: artistJobs.setImageLinksJobToken,
  beginImageLinksRun: artistJobs.beginImageLinksRun,
  claimImageLinksJobToken: artistJobs.claimImageLinksJobToken,
  getImageLinksJobState: artistJobs.getImageLinksJobState,
  getBioGenerationState: artistJobs.getBioGenerationState,
});
