/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The bio regeneration's write: the bio content and media the bio job
 * generated replace an artist's in one transaction, with the rows a human
 * owns kept.
 */

import { dataModel } from '@/lib/mongoose';

import { bioMediaFilter } from './bio-media-filter';
import { isUnsetOr } from './filter-kit';
import { runQuery } from './map-mongo-error';
import { runTransaction } from './transaction';

import type { ClientSession } from 'mongoose';

/** One generated bio image as the job hands it back. */
interface GeneratedImage {
  url: string;
  thumbnailUrl: string | null;
  title: string | null;
  attribution: string | null;
  license: string | null;
  licenseUrl: string | null;
  sourceUrl: string | null;
  originalUrl: string | null;
  width: number | null;
  height: number | null;
  isPrimary: boolean;
  kind: string | null;
  alt: string | null;
  hasFace: boolean | null;
  faceScore: number | null;
  contentHash?: string | null;
  perceptualHash?: string | null;
  sortOrder: number;
}

/** One generated reference link as the job hands it back. */
interface GeneratedLink {
  label: string;
  url: string;
  kind: string | null;
  sortOrder: number;
}

/** What a bio generation run replaces an artist's bio content with. */
export interface BioContentReplacement {
  shortBio: string;
  bio: string;
  altBio: string;
  genres: string | null;
  bioModel: string;
  images: GeneratedImage[];
  links: GeneratedLink[];
}

const urlKeysOf = (rows: Array<{ url: string }>): Set<string> =>
  new Set(rows.map(({ url }) => url.toLowerCase()));

/**
 * The generated links to insert: drops any whose URL matches a surviving
 * custom row and any that repeats an earlier URL, so the one-row-per-URL
 * index never trips. Both checks are case-insensitive; the first occurrence
 * of each URL is kept.
 */
const generatedLinks = (links: GeneratedLink[], customUrls: Set<string>): GeneratedLink[] => {
  const seen = new Set<string>();
  return links.filter(({ url }) => {
    const key = url.toLowerCase();
    if (customUrls.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/**
 * Genres are human-owned (ADR-0009): a run's genres fill only a field that
 * is blank NOW. One conditional write decides it against the artist as it
 * is, not against the snapshot sent to the job at dispatch, so an admin who
 * set genres while the run was in flight keeps them, and a run that produced
 * none clears nothing.
 */
const fillBlankGenres = async (
  artistId: string,
  genres: string | null,
  session: ClientSession
): Promise<void> => {
  if (!genres) return;
  await dataModel('artist')
    .updateMany({ _id: artistId, ...isUnsetOr('genres', '') }, { $set: { genres } })
    .session(session);
};

/**
 * Replace an artist's generated bio content in one transaction: overwrite
 * the short, long and alt bio and their provenance, fill genres only while
 * the stored field is blank, then delete and recreate ONLY the generated
 * media, so a regeneration never destroys a row a human owns
 * (`origin: 'custom'`, and for images `'linked'`). Incoming rows whose URL
 * case-insensitively matches a surviving one are skipped: the kept copy
 * wins. The job writes `altBio` too, so regeneration overwrites a
 * hand-written alt bio. NOT_FOUND when there is no such artist.
 */
export const replaceBioContent = async (
  artistId: string,
  content: BioContentReplacement
): Promise<void> => {
  await runQuery(() =>
    runTransaction(async (session) => {
      // One operation at a time: a transaction's operations share one session.
      const keptImages = await dataModel('artistBioImage')
        .find({ artistId, origin: { $in: ['custom', 'linked'] } }, { url: 1 })
        .session(session)
        .lean();
      const keptLinks = await dataModel('artistBioLink')
        .find({ artistId, ...bioMediaFilter.custom }, { url: 1 })
        .session(session)
        .lean();
      const replaced = { artistId, ...bioMediaFilter.generatedOrLegacy };
      await dataModel('artistBioImage').deleteMany(replaced).session(session);
      await dataModel('artistBioLink').deleteMany(replaced).session(session);
      const { shortBio, bio, altBio, bioModel } = content;
      await dataModel('artist')
        .updateOne(
          { _id: artistId },
          { $set: { shortBio, bio, altBio, bioModel, bioGeneratedAt: new Date() } }
        )
        .session(session)
        .orFail();
      const keptImageUrls = urlKeysOf(keptImages);
      const generated = { artistId, origin: 'generated' };
      await dataModel('artistBioImage').insertMany(
        content.images
          .filter(({ url }) => !keptImageUrls.has(url.toLowerCase()))
          .map((image) => ({ ...image, ...generated })),
        { session }
      );
      await dataModel('artistBioLink').insertMany(
        generatedLinks(content.links, urlKeysOf(keptLinks)).map((link) => ({
          ...link,
          ...generated,
        })),
        { session }
      );
      await fillBlankGenres(artistId, content.genres, session);
    })
  );
};
