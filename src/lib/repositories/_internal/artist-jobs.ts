/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An artist's two async jobs — bio generation and images from links — as
 * the artist repository exposes them: the status, progress and token
 * writes, the one-winner begin and claim, and the state the status
 * endpoints poll. Each job has columns of its own, so both can run at once.
 */

import { dataModel } from '@/lib/mongoose';
import type {
  ArtistBioImageRecord,
  ArtistBioLinkRecord,
  ArtistScalars,
} from '@/lib/types/domain/artist';
import type { BioProgress, BioStatus } from '@/lib/validation/bio-generation-schema';
import type { AsyncJobStatus } from '@/utils/async-job-lifecycle';

import { mayBeginRunFilter } from './async-job-where';
import { bioLinkFilter } from './bio-media-where';
import { runQuery } from './map-mongo-error';
import { projectionOf, toPartialRow } from './stored-rows';

const BIO_STATE_FIELDS = [
  'bioStatus',
  'bioError',
  'bioStartedAt',
  'bioJobToken',
  'bioProgress',
  'bioGeneratedAt',
  'slug',
  'shortBio',
  'bio',
  'altBio',
  'genres',
  'bioModel',
] as const;

const BIO_STATE_IMAGE_FIELDS = [
  'id',
  'url',
  'thumbnailUrl',
  'title',
  'attribution',
  'license',
  'licenseUrl',
  'sourceUrl',
  'originalUrl',
  'width',
  'height',
  'isPrimary',
  'kind',
  'alt',
  'hasFace',
  'faceScore',
  'origin',
  'displayOrder',
] as const;

const BIO_STATE_LINK_FIELDS = ['id', 'label', 'url', 'kind', 'origin'] as const;

const IMAGE_LINKS_STATE_FIELDS = [
  'slug',
  'imageLinksStatus',
  'imageLinksError',
  'imageLinksStartedAt',
  'imageLinksJobToken',
  'imageLinksAddedCount',
] as const;

type BioStateField = (typeof BIO_STATE_FIELDS)[number];
type ImageLinksStateField = (typeof IMAGE_LINKS_STATE_FIELDS)[number];

/**
 * What {@link ArtistRepository.getBioGenerationState} answers: the async
 * lifecycle fields (with the latest `bioProgress` checkpoint), the persisted
 * bio content the admin form populates from, the pool in order, and the
 * reference links in order.
 */
export type BioGenerationStateRecord = Pick<ArtistScalars, BioStateField> & {
  bioImages: Array<Pick<ArtistBioImageRecord, (typeof BIO_STATE_IMAGE_FIELDS)[number]>>;
  bioLinks: Array<Pick<ArtistBioLinkRecord, (typeof BIO_STATE_LINK_FIELDS)[number]>>;
};

/** What {@link ArtistRepository.getImageLinksJobState} answers: the job columns plus the slug. */
export type ImageLinksJobStateRecord = Pick<ArtistScalars, ImageLinksStateField>;

/** Write `fields` to the artist; NOT_FOUND when there is no such artist. */
const setOnArtist = async (artistId: string, fields: Partial<ArtistScalars>): Promise<void> => {
  await runQuery(async () => {
    await dataModel('artist').updateOne({ _id: artistId }, { $set: fields }).orFail();
  });
};

/** One conditional write; true iff this caller's write matched the artist. */
const setIfMatched = async (filter: object, fields: Partial<ArtistScalars>): Promise<boolean> =>
  runQuery(async () => {
    const { matchedCount } = await dataModel('artist').updateOne(filter, { $set: fields });
    return matchedCount === 1;
  });

export const artistJobs = {
  /**
   * Update the async bio-generation lifecycle fields. `error`/`startedAt`
   * are only written when given, so a status flip can leave them alone.
   * Marking a run `pending` also clears any prior `bioProgress`, so a new run
   * never surfaces the previous run's stage in the polled timeline.
   */
  setBioStatus: async (
    artistId: string,
    status: BioStatus,
    opts: { error?: string | null; startedAt?: Date | null } = {}
  ): Promise<void> =>
    setOnArtist(artistId, {
      bioStatus: status,
      ...(opts.error !== undefined ? { bioError: opts.error } : {}),
      ...(opts.startedAt !== undefined ? { bioStartedAt: opts.startedAt } : {}),
      ...(status === 'pending' ? { bioProgress: null } : {}),
    }),

  /**
   * Persist (or clear, with `null`) the latest async-generation progress
   * checkpoint. Written by the progress channel once it has verified the
   * per-job token; that channel never claims the token (only the completion
   * callback does).
   */
  setBioProgress: async (artistId: string, progress: BioProgress | null): Promise<void> =>
    setOnArtist(artistId, { bioProgress: progress }),

  /** Set (or clear, with null) the per-job async-callback token for an artist. */
  setBioJobToken: async (artistId: string, token: string | null): Promise<void> =>
    setOnArtist(artistId, { bioJobToken: token }),

  /**
   * Begin a bio-generation run with one conditional write: the job flips to
   * `processing` and records its start unless it is already `processing`
   * with a fresh start (`mayBeginRunFilter`). Two runners racing for one job
   * both pass a read; only one passes this write. True iff THIS caller began it.
   */
  beginBioRun: async (artistId: string, now: Date): Promise<boolean> =>
    setIfMatched(
      { _id: artistId, ...mayBeginRunFilter('bioStatus', 'bioStartedAt', now) },
      { bioStatus: 'processing', bioStartedAt: now, bioError: null }
    ),

  /**
   * Claim the async bio job iff the stored token matches AND the job is still
   * processing, clearing the token so only ONE concurrent callback wins.
   * True iff THIS caller claimed it.
   */
  claimBioJobToken: async (artistId: string, token: string): Promise<boolean> =>
    setIfMatched(
      { _id: artistId, bioJobToken: token, bioStatus: 'processing' },
      { bioJobToken: null }
    ),

  /**
   * Update the async images-from-links lifecycle fields. `error`/`startedAt`/
   * `addedCount` are only written when given; marking a run `pending` clears
   * the previous run's `imageLinksAddedCount` so a stale count never toasts.
   */
  setImageLinksStatus: async (
    artistId: string,
    status: AsyncJobStatus,
    opts: { error?: string | null; startedAt?: Date | null; addedCount?: number | null } = {}
  ): Promise<void> =>
    setOnArtist(artistId, {
      imageLinksStatus: status,
      ...(opts.error !== undefined ? { imageLinksError: opts.error } : {}),
      ...(opts.startedAt !== undefined ? { imageLinksStartedAt: opts.startedAt } : {}),
      ...(opts.addedCount !== undefined ? { imageLinksAddedCount: opts.addedCount } : {}),
      ...(status === 'pending' && opts.addedCount === undefined
        ? { imageLinksAddedCount: null }
        : {}),
    }),

  /** Set (or clear, with null) the per-job callback token of the images-from-links job. */
  setImageLinksJobToken: async (artistId: string, token: string | null): Promise<void> =>
    setOnArtist(artistId, { imageLinksJobToken: token }),

  /** Begin an images-from-links run with one conditional write; see `beginBioRun`. */
  beginImageLinksRun: async (artistId: string, now: Date): Promise<boolean> =>
    setIfMatched(
      { _id: artistId, ...mayBeginRunFilter('imageLinksStatus', 'imageLinksStartedAt', now) },
      { imageLinksStatus: 'processing', imageLinksStartedAt: now, imageLinksError: null }
    ),

  /** Claim the images-from-links job; see `claimBioJobToken`. */
  claimImageLinksJobToken: async (artistId: string, token: string): Promise<boolean> =>
    setIfMatched(
      { _id: artistId, imageLinksJobToken: token, imageLinksStatus: 'processing' },
      { imageLinksJobToken: null }
    ),

  /** The images-from-links job columns plus the slug, for revalidation; null for no artist. */
  getImageLinksJobState: async (artistId: string): Promise<ImageLinksJobStateRecord | null> =>
    runQuery(async () => {
      const artist = await dataModel('artist')
        .findById(artistId, projectionOf(IMAGE_LINKS_STATE_FIELDS))
        .lean();
      if (!artist) return null;
      return toPartialRow('artist', artist, IMAGE_LINKS_STATE_FIELDS);
    }),

  /**
   * The async bio-generation state plus the persisted bio content, so the
   * status endpoint can report progress and hand back the finished bio for
   * the admin form to populate; null for no artist.
   */
  getBioGenerationState: async (artistId: string): Promise<BioGenerationStateRecord | null> =>
    runQuery(async () => {
      const artist = await dataModel('artist')
        .findById(artistId, projectionOf(BIO_STATE_FIELDS))
        .lean();
      if (!artist) return null;
      const [images, links] = await Promise.all([
        dataModel('artistBioImage')
          .find({ artistId }, projectionOf(BIO_STATE_IMAGE_FIELDS))
          .sort({ sortOrder: 1 })
          .lean(),
        dataModel('artistBioLink')
          .find({ artistId, ...bioLinkFilter.reference }, projectionOf(BIO_STATE_LINK_FIELDS))
          .sort({ sortOrder: 1 })
          .lean(),
      ]);
      return {
        ...toPartialRow('artist', artist, BIO_STATE_FIELDS),
        bioImages: images.map((image) =>
          toPartialRow('artistBioImage', image, BIO_STATE_IMAGE_FIELDS)
        ),
        bioLinks: links.map((link) => toPartialRow('artistBioLink', link, BIO_STATE_LINK_FIELDS)),
      };
    }),
};
