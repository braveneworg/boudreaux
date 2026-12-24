/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import type {
  ArtistHomeSearchMatch,
  ArtistListFilters,
  ArtistListingFilters,
  ArtistListingRecord,
  ArtistSearchMatch,
  ArtistWithReleaseGraph,
} from '@/lib/types/domain/artist';

import { artistAdminReads } from './_internal/artist-admin-reads';
import { replaceBioContent } from './_internal/artist-bio-content';
import { artistJobs } from './_internal/artist-jobs';
import * as artistListings from './_internal/artist-listings';
import { findPublishedBySlugWithReleases } from './_internal/artist-page-read';
import { artistWrites } from './_internal/artist-writes';
import { runQuery } from './_internal/map-mongo-error';

export type { ArtistCountFilters, ArtistNameKeys } from './_internal/artist-admin-reads';
export type { BioGenerationStateRecord, ImageLinksJobStateRecord } from './_internal/artist-jobs';
export type { ArtistPublisher } from './_internal/artist-writes';

/**
 * Data-access layer for the Artist and ArtistRelease models, on Mongoose
 * (ADR-0036). Each group of methods lives in its own `_internal/` module;
 * every one returns hand-written domain types, and failures surface as
 * vendor-neutral `DataError`s.
 */
export class ArtistRepository {
  // The public artist listings; see `_internal/artist-listings.ts`. The
  // modules behind them, and behind the page's read below, translate no
  // failure of their own, so each read is translated here, where it enters
  // the repository.
  static listListed = (filters: ArtistListingFilters): Promise<ArtistListingRecord[]> =>
    runQuery(() => artistListings.listListed(filters));
  static searchPublished = (filters: ArtistListFilters): Promise<ArtistSearchMatch[]> =>
    runQuery(() => artistListings.searchPublished(filters));
  static searchForHomeNav = (
    filters: Pick<ArtistListFilters, 'search' | 'skip' | 'take'>
  ): Promise<ArtistHomeSearchMatch[]> => runQuery(() => artistListings.searchForHomeNav(filters));

  // The public artist page's read; see `_internal/artist-page-read.ts`.
  static findPublishedBySlugWithReleases = (slug: string): Promise<ArtistWithReleaseGraph | null> =>
    runQuery(() => findPublishedBySlugWithReleases(slug));

  // The bio regeneration's write; see `_internal/artist-bio-content.ts`.
  static replaceBioContent = replaceBioContent;

  // The admin's and the find-or-create flow's writes; see `_internal/artist-writes.ts`.
  static create = artistWrites.create;
  static createWithSelect = artistWrites.createWithSelect;
  static update = artistWrites.update;
  static delete = artistWrites.delete;

  // The admin's reads and the lookups by id and name; see `_internal/artist-admin-reads.ts`.
  static listVocabularySource = artistAdminReads.listVocabularySource;
  static findById = artistAdminReads.findById;
  static findMany = artistAdminReads.findMany;
  static count = artistAdminReads.count;
  static existsById = artistAdminReads.existsById;
  static findNameById = artistAdminReads.findNameById;
  static findByNameKeys = artistAdminReads.findByNameKeys;

  // An artist's two async jobs; see `_internal/artist-jobs.ts`.
  static setBioStatus = artistJobs.setBioStatus;
  static setBioProgress = artistJobs.setBioProgress;
  static setBioJobToken = artistJobs.setBioJobToken;
  static beginBioRun = artistJobs.beginBioRun;
  static claimBioJobToken = artistJobs.claimBioJobToken;
  static setImageLinksStatus = artistJobs.setImageLinksStatus;
  static setImageLinksJobToken = artistJobs.setImageLinksJobToken;
  static beginImageLinksRun = artistJobs.beginImageLinksRun;
  static claimImageLinksJobToken = artistJobs.claimImageLinksJobToken;
  static getImageLinksJobState = artistJobs.getImageLinksJobState;
  static getBioGenerationState = artistJobs.getBioGenerationState;
}
