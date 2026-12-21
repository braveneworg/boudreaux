/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type {
  ArtistBioImageRecord,
  BioImageFingerprint,
  CreateArtistBioImageData,
} from '@/lib/types/domain/artist';

import { batchImage, nextImageSortOrder, poolOf, uploadedImage } from './_internal/bio-image-pool';
import { bioImageFilter } from './_internal/bio-media-filter';
import { runQuery } from './_internal/map-mongo-error';
import { projectionOf, toPartialRow, toRow, type Row } from './_internal/stored-rows';
import { runTransaction } from './_internal/transaction';

import type { AssertExact } from './_internal/drift';

// Drift guard: fail typecheck if ArtistBioImageRecord diverges from the stored row.
type _ArtistBioImageDrift = AssertExact<ArtistBioImageRecord, Row<'artistBioImage'>>;
const _artistBioImageDrift: _ArtistBioImageDrift = true;

/** What the delete guard reads about a row: its position and its artist's publish state. */
export interface BioImageDisplayState {
  artistId: string;
  displayOrder: number | null;
  artist: { publishedOn: Date | null };
}

/** Bio image row projection used by the save-time full re-host pass. */
export interface BioImageRehostRow {
  id: string;
  url: string;
  thumbnailUrl: string | null;
  originalUrl: string | null;
}

/** The projection the display-image rules read before choosing rows. */
export interface BioImageEligibilityRow {
  id: string;
  alt: string | null;
  origin: string | null;
}

const REHOST_FIELDS = ['id', 'url', 'thumbnailUrl', 'originalUrl'] as const;
const ELIGIBILITY_FIELDS = ['id', 'alt', 'origin'] as const;
const FINGERPRINT_FIELDS = ['id', 'url', 'contentHash', 'perceptualHash'] as const;

/** Set one field of one row; NOT_FOUND when no row has the id. */
const setOnImage = async (
  imageId: string,
  fields: Partial<ArtistBioImageRecord>
): Promise<void> => {
  await runQuery(async () => {
    await dataModel('artistBioImage').updateOne({ _id: imageId }, { $set: fields }).orFail();
  });
};

/**
 * Data access for `ArtistBioImage` rows — the images discovered during AI bio
 * generation or added by an admin. A child collection of the `Artist`
 * aggregate; the atomic generate-time replace (`ArtistRepository.replaceBioContent`)
 * still writes these rows inside its own transaction, so this repository owns
 * the standalone (à-la-carte) image operations.
 */
export class ArtistBioImageRepository {
  /** Creates a single bio image row (manual upload / curated addition),
   *  appending it after the artist's current highest `sortOrder`. */
  static async create(data: CreateArtistBioImageData): Promise<ArtistBioImageRecord> {
    return runQuery(async () => {
      const stored = uploadedImage(data, await nextImageSortOrder(data.artistId));
      return toRow('artistBioImage', (await dataModel('artistBioImage').create(stored)).toObject());
    });
  }

  /**
   * Inserts a batch of bio image rows (the images-from-links job's survivors)
   * after the artist's current highest `sortOrder`, preserving batch order, in
   * one `insertMany` rather than concurrent creates. Returns the number of
   * rows inserted; an empty batch is a no-op.
   */
  static async createMany(rows: CreateArtistBioImageData[]): Promise<number> {
    if (rows.length === 0) return 0;
    const [{ artistId }] = rows;
    return runQuery(async () => {
      const base = await nextImageSortOrder(artistId);
      const inserted = await dataModel('artistBioImage').insertMany(
        rows.map((data, index) => batchImage(data, base + index))
      );
      return inserted.length;
    });
  }

  /** The set of every URL the artist's pool already holds — stored CDN URLs
   *  and the external `originalUrl`s they were re-hosted from — so a scrape can
   *  skip images that are already in the pool before re-hosting them. */
  static async findExistingUrls(artistId: string): Promise<Set<string>> {
    const rows = await runQuery(() => poolOf({ artistId }, ['id', 'url', 'originalUrl']));
    return new Set(
      rows.flatMap(({ url, originalUrl }) => (originalUrl ? [url, originalUrl] : [url]))
    );
  }

  /**
   * The content fingerprints of the artist's pool images, optionally limited
   * to `origins`, so a re-host can skip a byte- or near-identical copy served
   * under a new URL. Rows without either hash (re-hosted before hashes were
   * stored, or manual uploads) are left out.
   */
  static async findFingerprints(
    artistId: string,
    origins?: ReadonlyArray<'custom' | 'linked'>
  ): Promise<BioImageFingerprint[]> {
    const filter = origins ? { artistId, origin: { $in: [...origins] } } : { artistId };
    const rows = await runQuery(() => poolOf(filter, FINGERPRINT_FIELDS));
    return rows.flatMap(({ url, contentHash, perceptualHash }) =>
      contentHash || perceptualHash ? [{ url, contentHash, perceptualHash }] : []
    );
  }

  /** How many of the artist's rows a human has chosen — the publish gate's read (ADR-0019). */
  static async countChosen(artistId: string): Promise<number> {
    return runQuery(async () =>
      dataModel('artistBioImage').countDocuments({ artistId, ...bioImageFilter.chosen })
    );
  }

  /** The row's chosen position and its artist's publish state, or null when the row is unknown. */
  static async findDisplayState(imageId: string): Promise<BioImageDisplayState | null> {
    return runQuery(async () => {
      const fields = ['id', 'artistId', 'displayOrder'] as const;
      const image = await dataModel('artistBioImage')
        .findById(imageId, projectionOf(fields))
        .lean();
      if (!image) return null;
      const { artistId, displayOrder } = toPartialRow('artistBioImage', image, fields);
      const artist = await dataModel('artist')
        .findById(artistId, projectionOf(['id', 'publishedOn']))
        .lean();
      const publishedOn = artist
        ? toPartialRow('artist', artist, ['publishedOn']).publishedOn
        : null;
      return { artistId, displayOrder, artist: { publishedOn } };
    });
  }

  /** Deletes a single discovered bio image row (palette X) and returns its
   *  stored URLs so the caller can clean up the CDN thumbnail. Bio images are
   *  no rule's parent, so the row goes alone. */
  static async delete(imageId: string): Promise<{ url: string; thumbnailUrl: string | null }> {
    return runQuery(async () => {
      const fields = ['id', 'url', 'thumbnailUrl'] as const;
      const removed = await dataModel('artistBioImage')
        .findOneAndDelete({ _id: imageId }, { projection: projectionOf(fields) })
        .orFail()
        .lean();
      const { url, thumbnailUrl } = toPartialRow('artistBioImage', removed, fields);
      return { url, thumbnailUrl };
    });
  }

  /** Lists an artist's bio image rows with the URLs needed to decide whether a
   *  save-time full re-host is required (thumbnail → originalUrl upgrade). */
  static async findForRehost(artistId: string): Promise<BioImageRehostRow[]> {
    return runQuery(() => poolOf({ artistId }, REHOST_FIELDS));
  }

  /** Lists an artist's admin-uploaded (`origin: 'custom'`) bio image URLs in
   *  sort order — used to seed the Lambda's face-matching reference images. */
  static async findCustomUrls(artistId: string): Promise<string[]> {
    return runQuery(async () => {
      const rows = await dataModel('artistBioImage')
        .find({ artistId, origin: 'custom' }, projectionOf(['id', 'url']))
        .sort({ sortOrder: 1 })
        .lean();
      return rows.map((row) => toPartialRow('artistBioImage', row, ['url']).url);
    });
  }

  /** Points a bio image row at its upgraded (fully re-hosted) CDN URL. */
  static async updateUrl(imageId: string, url: string): Promise<void> {
    await setOnImage(imageId, { url });
  }

  /** Updates a single bio image row's attribution text (admin edit). */
  static async updateAttribution(imageId: string, attribution: string | null): Promise<void> {
    await setOnImage(imageId, { attribution });
  }

  /** Updates a single bio image row's alt text (admin edit). */
  static async updateAlt(imageId: string, alt: string | null): Promise<void> {
    await setOnImage(imageId, { alt });
  }

  /** Lists an artist's full bio image rows in pool (`sortOrder`) order. */
  static async findManyByArtist(artistId: string): Promise<ArtistBioImageRecord[]> {
    return runQuery(async () => {
      const rows = await dataModel('artistBioImage')
        .find({ artistId })
        .sort({ sortOrder: 1 })
        .lean();
      return rows.map((row) => toRow('artistBioImage', row));
    });
  }

  /**
   * Reads the eligibility projection of the given rows, scoped to the artist
   * so a row belonging to another artist is simply absent from the result.
   */
  static async findManyByIds(artistId: string, ids: string[]): Promise<BioImageEligibilityRow[]> {
    if (ids.length === 0) return [];
    return runQuery(() => poolOf({ artistId, _id: { $in: ids } }, ELIGIBILITY_FIELDS));
  }

  /**
   * Replaces the artist's display images with `orderedIds` in one transaction:
   * every position for the artist is cleared, then each given row takes its
   * index as `displayOrder` and is promoted to `origin: 'custom'` so a bio
   * regeneration keeps it (`ArtistRepository.replaceBioContent` deletes only
   * non-custom rows). The filter carries `artistId` so a foreign row id can
   * never be written: it fails the write with NOT_FOUND and rolls it back.
   * Callers validate uniqueness, ownership, and alt-text eligibility first.
   */
  static async setDisplayOrder(artistId: string, orderedIds: string[]): Promise<void> {
    await runQuery(() =>
      runTransaction(async (session) => {
        await dataModel('artistBioImage')
          .updateMany({ artistId }, { $set: { displayOrder: null } })
          .session(session);
        for (const [displayOrder, id] of orderedIds.entries()) {
          await dataModel('artistBioImage')
            .updateOne({ _id: id, artistId }, { $set: { displayOrder, origin: 'custom' } })
            .session(session)
            .orFail();
        }
      })
    );
  }
}
