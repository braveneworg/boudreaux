/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type { ArtistBioLinkRecord, CreateArtistBioLinkData } from '@/lib/types/domain/artist';

import { runQuery } from './_internal/map-mongo-error';
import { projectionOf, toRow, type Row } from './_internal/stored-rows';

import type { AssertExact } from './_internal/drift';

// Drift guard: fail typecheck if ArtistBioLinkRecord diverges from the stored row.
type _ArtistBioLinkDrift = AssertExact<ArtistBioLinkRecord, Row<'artistBioLink'>>;
const _artistBioLinkDrift: _ArtistBioLinkDrift = true;

/** A read bio link as its row, or null when none was found. */
const toLinkOrNull = (stored: unknown): ArtistBioLinkRecord | null =>
  stored ? toRow('artistBioLink', stored) : null;

/** The sortOrder after the artist's highest, or 0 when the artist has no links yet. */
const nextSortOrder = async (artistId: string): Promise<number> => {
  const highest = await dataModel('artistBioLink')
    .findOne({ artistId }, projectionOf(['id', 'sortOrder']))
    .sort({ sortOrder: -1 })
    .lean();
  return highest ? toRow('artistBioLink', highest).sortOrder + 1 : 0;
};

const createLink = async (
  data: Omit<ArtistBioLinkRecord, 'id' | 'kind'> & { kind?: string | null }
): Promise<ArtistBioLinkRecord> =>
  toRow('artistBioLink', (await dataModel('artistBioLink').create(data)).toObject());

/** Set `fields` on one link and answer it as stored after; NOT_FOUND when none has the id. */
const setOnLink = async (
  id: string,
  fields: Partial<ArtistBioLinkRecord>
): Promise<ArtistBioLinkRecord> =>
  toRow(
    'artistBioLink',
    await dataModel('artistBioLink')
      .findOneAndUpdate({ _id: id }, { $set: fields }, { returnDocument: 'after' })
      .orFail()
      .lean()
  );

/** Delete one link; links are no rule's parent. NOT_FOUND when none has the id. */
const deleteLink = async (id: string): Promise<void> => {
  await dataModel('artistBioLink').deleteOne({ _id: id }).orFail();
};

/** Set `fields` on one link; NOT_FOUND when none has the id. */
const updateLink = async (id: string, fields: Partial<ArtistBioLinkRecord>): Promise<void> => {
  await dataModel('artistBioLink').updateOne({ _id: id }, { $set: fields }).orFail();
};

/**
 * Data access for `ArtistBioLink` rows — the reference links discovered during
 * AI bio generation or authored by an admin. A child collection of the `Artist`
 * aggregate; the atomic generate-time replace (`ArtistRepository.replaceBioContent`)
 * still writes these rows inside its own transaction, so this repository owns
 * the standalone (à-la-carte) link operations.
 */
export class ArtistBioLinkRepository {
  /** Creates a single bio link row (admin-authored custom link), appending it
   *  after the artist's current highest `sortOrder`. */
  static async create(data: CreateArtistBioLinkData): Promise<ArtistBioLinkRecord> {
    return runQuery(async () =>
      createLink({
        artistId: data.artistId,
        label: data.label,
        url: data.url,
        kind: data.kind,
        // The admin-authored path only ever creates custom rows, so a
        // regeneration preserves them (see `replaceBioContent`).
        origin: data.origin ?? 'custom',
        sortOrder: await nextSortOrder(data.artistId),
        reference: data.reference ?? true,
        imageSource: data.imageSource ?? false,
      })
    );
  }

  /**
   * Drops the reference role from one link row (palette X). A row that also
   * serves as an image source keeps that role and merely loses the flag;
   * any other row is deleted. An unknown id is a no-op. Each write's filter
   * names the role it depends on, so no read can go stale before the write.
   */
  static async removeReference(linkId: string): Promise<void> {
    await runQuery(async () => {
      const { matchedCount } = await dataModel('artistBioLink').updateOne(
        { _id: linkId, imageSource: true },
        { $set: { reference: false } }
      );
      if (matchedCount > 0) return;
      await dataModel('artistBioLink').deleteOne({ _id: linkId, imageSource: { $ne: true } });
    });
  }

  /** Grants the reference role back to a row that was image-source only, so
   *  the URL reappears in the palette, the bio payload and the public links. */
  static async restoreReference(linkId: string): Promise<ArtistBioLinkRecord> {
    return runQuery(() => setOnLink(linkId, { reference: true }));
  }

  /** Lists the artist's image-source links (rows flagged `imageSource`) in
   *  sort order — the pages the images-from-links job reads for photos. */
  static async findImageSources(artistId: string): Promise<ArtistBioLinkRecord[]> {
    return runQuery(async () => {
      const found = await dataModel('artistBioLink')
        .find({ artistId, imageSource: true })
        .sort({ sortOrder: 1 })
        .lean();
      return found.map((link) => toRow('artistBioLink', link));
    });
  }

  /**
   * Flags a URL as an image source for the artist. The `(artistId, url)` index
   * allows one row per URL, so a URL already stored as a reference link gets
   * its `imageSource` flag set (keeping its reference role) rather than a
   * second row — and is promoted to `origin: 'custom'`, since a human chose it
   * and `replaceBioContent` deletes every generated row on regeneration. A new
   * URL becomes an image-only custom row (`reference: false`) so it stays out
   * of the palette, the bio payload and the public links.
   */
  static async upsertImageSource(
    artistId: string,
    url: string,
    label: string
  ): Promise<ArtistBioLinkRecord> {
    return runQuery(async () => {
      const existing = toLinkOrNull(
        await dataModel('artistBioLink').findOne({ artistId, url }).lean()
      );
      if (existing?.imageSource) return existing;
      if (existing) return setOnLink(existing.id, { imageSource: true, origin: 'custom' });
      return createLink({
        artistId,
        label,
        url,
        kind: 'other',
        origin: 'custom',
        sortOrder: await nextSortOrder(artistId),
        reference: false,
        imageSource: true,
      });
    });
  }

  /**
   * Drops the image-source role from one of the artist's links. A row that is
   * image-source only is deleted; a row that also plays the reference role
   * merely loses the flag. Returns `false` when no such image-source row
   * belongs to the artist (a foreign or stale id is a no-op, never an error).
   */
  static async removeImageSource(artistId: string, linkId: string): Promise<boolean> {
    return runQuery(async () => {
      const row = toLinkOrNull(
        await dataModel('artistBioLink')
          .findOne({ _id: linkId, artistId, imageSource: true })
          .lean()
      );
      if (!row) return false;
      await (row.reference === false
        ? deleteLink(linkId)
        : updateLink(linkId, { imageSource: false }));
      return true;
    });
  }

  /** Finds one bio link row for an artist by exact URL, or null when none.
   *  Used to dedupe the admin add-link path so the same URL is never stored
   *  twice (whether it was previously added as custom or discovered). */
  static async findByUrl(artistId: string, url: string): Promise<ArtistBioLinkRecord | null> {
    return runQuery(async () =>
      toLinkOrNull(await dataModel('artistBioLink').findOne({ artistId, url }).lean())
    );
  }
}
