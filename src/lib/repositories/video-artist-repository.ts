/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type { VideoArtistRole } from '@/lib/types/domain/video-artist';

import { runQuery } from './_internal/map-mongo-error';
import { projectionOf, toPartialRow } from './_internal/stored-rows';
import { runTransaction } from './_internal/transaction';

/** Artist identity projection joined onto each VideoArtist row for enrichment. */
export interface VideoArtistWithArtist {
  artistId: string;
  role: VideoArtistRole;
  sortOrder: number;
  artist: {
    displayName: string | null;
    firstName: string;
    middleName: string | null;
    surname: string;
    akaNames: string | null;
    bornOn: Date | null;
  };
}

/** The artist fields enrichment compares suggestions against. */
const IDENTITY_FIELDS = [
  'displayName',
  'firstName',
  'middleName',
  'surname',
  'akaNames',
  'bornOn',
] as const;

const CREDIT_FIELDS = ['artistId', 'role', 'sortOrder'] as const;

/**
 * Data access for the artists a video credits. Returns hand-written domain
 * types; failures surface as a `DataError`.
 */
export class VideoArtistRepository {
  /**
   * Replace a video's artist credits in one transaction: the old rows go,
   * then the new ones are stored.
   */
  static async replaceForVideo(
    videoId: string,
    rows: ReadonlyArray<{ artistId: string; role: VideoArtistRole; sortOrder: number }>
  ): Promise<void> {
    await runTransaction(async (session) => {
      await dataModel('videoArtist').deleteMany({ videoId }).session(session);
      if (rows.length === 0) return;
      await dataModel('videoArtist').insertMany(
        rows.map((row) => ({ ...row, videoId })),
        { session }
      );
    });
  }

  /**
   * List a video's artist credits (sortOrder asc) with each artist's
   * identity. A credit whose artist is not stored is left out, where Prisma
   * failed the whole read.
   */
  static async findByVideoId(videoId: string): Promise<VideoArtistWithArtist[]> {
    return runQuery(async () => {
      const credits = (
        await dataModel('videoArtist')
          .find({ videoId }, projectionOf(CREDIT_FIELDS))
          .sort({ sortOrder: 1 })
          .lean()
      ).map((credit) => toPartialRow('videoArtist', credit, CREDIT_FIELDS));
      const artists = await dataModel('artist')
        .find(
          { _id: { $in: credits.map(({ artistId }) => artistId) } },
          projectionOf(IDENTITY_FIELDS)
        )
        .lean();
      const identities = new Map(
        artists.map((artist) => [
          String(artist._id),
          toPartialRow('artist', artist, IDENTITY_FIELDS),
        ])
      );
      return credits.flatMap((credit) => {
        const artist = identities.get(credit.artistId);
        return artist ? [{ ...credit, artist }] : [];
      });
    });
  }

  /** Delete every artist credit of a video (video hard-delete cleanup). */
  static async deleteByVideoId(videoId: string): Promise<void> {
    await runQuery(async () => {
      await dataModel('videoArtist').deleteMany({ videoId });
    });
  }
}
