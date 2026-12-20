/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The artist writes the admin and the find-or-create-by-name flow make:
 * create, update with the publisher stamp, and the hard delete that takes
 * every row referencing the artist with it.
 */

import { dataModel } from '@/lib/mongoose';
import type {
  Artist,
  ArtistNameRecord,
  ArtistScalars,
  ArtistUrlInput,
  CreateArtistData,
  UpdateArtistData,
} from '@/lib/types/domain/artist';

import { withAdminRelationsOf } from './artist-admin-relations';
import { artistFilter } from './artist-filter';
import { renumberCredits } from './credit-positions';
import { deleteRecords } from './delete-records';
import { runQuery } from './map-mongo-error';
import { toRow } from './stored-rows';
import { runTransaction } from './transaction';

import type { ClientSession } from 'mongoose';

/** Who publishes an artist, recorded on the write that first publishes it (ADR-0015). */
export interface ArtistPublisher {
  publishedBy?: string;
}

const AFTER = { returnDocument: 'after' } as const;

/** The stored fields of a new artist; the links composite is stored whole or not at all. */
const createdFields = ({ urls: _urls, links, ...scalars }: CreateArtistData): object => ({
  ...scalars,
  ...(links ? { links } : {}),
});

/**
 * An artist update: the fields given, and the links composite written whole,
 * or removed for a `null`. A field left undefined is not written.
 */
const updateOf = ({ links, ...rest }: UpdateArtistData): object => {
  const given = Object.entries({ ...rest, ...(links ? { links } : {}) }).filter(
    ([, value]) => value !== undefined
  );
  return {
    ...(given.length > 0 ? { $set: Object.fromEntries(given) } : {}),
    ...(links === null ? { $unset: { links: 1 } } : {}),
  };
};

/**
 * Link each platform url to the artist: one no row has is created with its
 * id, and one that exists is taken over without a rewrite.
 */
const linkUrls = async (
  artistId: string,
  urls: ArtistUrlInput[],
  session: ClientSession
): Promise<void> => {
  for (const { id, platform, url } of urls) {
    await dataModel('url')
      .updateOne(
        { _id: id },
        { $set: { artistId }, $setOnInsert: { platform, url } },
        { upsert: true }
      )
      .session(session);
  }
};

/** Store a new artist and link its urls, in one transaction; answers its scalars. */
const insertArtist = async (data: CreateArtistData): Promise<ArtistScalars> =>
  runTransaction(async (session) => {
    const [created] = await dataModel('artist').create([createdFields(data)], { session });
    const artist = toRow('artist', created.toObject());
    await linkUrls(artist.id, data.urls ?? [], session);
    return artist;
  });

/** Update the artist; NOT_FOUND when there is no such artist. */
const updateArtist = async (
  id: string,
  data: UpdateArtistData,
  session?: ClientSession
): Promise<ArtistScalars> => {
  const updating = dataModel('artist').findOneAndUpdate({ _id: id }, updateOf(data), AFTER);
  const stored = await (session ? updating.session(session) : updating).orFail().lean();
  return toRow('artist', stored);
};

export const artistWrites = {
  /** Create a new artist, answering the admin payload. */
  create: async (data: CreateArtistData): Promise<Artist> =>
    runQuery(async () => withAdminRelationsOf(await insertArtist(data))),

  /** Create an artist answering only its name (the find-or-create flow). */
  createWithSelect: async (data: CreateArtistData): Promise<ArtistNameRecord> =>
    runQuery(async () => {
      const { id, displayName, firstName, surname } = await insertArtist(data);
      return { id, displayName, firstName, surname };
    }),

  /**
   * Update an artist by id, answering the admin payload. When the write sets
   * `publishedOn`, `publishedBy` records the given admin, but only if the
   * stored artist is not published yet: a save of a public artist sends its
   * date again and must not change who published it (ADR-0015). The stamp
   * and the update share one transaction; the stamp is an `updateMany`, a
   * write that may match nothing.
   */
  update: async (
    id: string,
    data: UpdateArtistData,
    { publishedBy }: ArtistPublisher = {}
  ): Promise<Artist> =>
    runQuery(async () => {
      const artist =
        data.publishedOn && publishedBy
          ? await runTransaction(async (session) => {
              await dataModel('artist')
                .updateMany({ _id: id, ...artistFilter.unpublished }, { $set: { publishedBy } })
                .session(session);
              return updateArtist(id, data, session);
            })
          : await updateArtist(id, data);
      return withAdminRelationsOf(artist);
    }),

  /**
   * Hard-delete an artist by id in one transaction, with every row that
   * references it: catalog joins (labels, release credits, featured-artist
   * links, urls, bio images and links, video credits), band memberships in
   * both directions, and its gallery urls. Each release it was credited on
   * keeps its other credits numbered 0..n-1. The gallery urls and the artist
   * go by the delete rules, so a release link to one of its urls refuses the
   * whole delete, and its tour headlines go with it. Answers its scalars;
   * NOT_FOUND when there is no such artist.
   */
  delete: async (id: string): Promise<ArtistScalars> =>
    runQuery(() =>
      runTransaction(async (session) => {
        const stored = await dataModel('artist').findById(id).session(session).orFail().lean();
        const byArtist = { artistId: id };
        await dataModel('artistMember')
          .deleteMany({ $or: [byArtist, { memberId: id }] })
          .session(session);
        await dataModel('artistLabel').deleteMany(byArtist).session(session);
        const credited = await dataModel('artistRelease')
          .distinct('releaseId', byArtist)
          .session(session);
        await dataModel('artistRelease').deleteMany(byArtist).session(session);
        for (const releaseId of credited) {
          await renumberCredits(String(releaseId), session);
        }
        await dataModel('artistFeaturedArtist').deleteMany(byArtist).session(session);
        await dataModel('artistUrl').deleteMany(byArtist).session(session);
        await dataModel('artistBioImage').deleteMany(byArtist).session(session);
        await dataModel('artistBioLink').deleteMany(byArtist).session(session);
        await dataModel('videoArtist').deleteMany(byArtist).session(session);
        await deleteRecords('url', byArtist, session);
        await deleteRecords('artist', { _id: id }, session);
        return toRow('artist', stored);
      })
    ),
};
