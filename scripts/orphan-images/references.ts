/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { EVERY_ROW } from '../database/filters';

import type { ToolDatabase } from '../database/open-database';

/** Extract the S3 key from a CDN/HTTPS URL. Returns null for non-URL inputs. */
export const extractS3KeyFromUrl = (url: string | null | undefined): string | null => {
  if (!url || typeof url !== 'string') return null;
  if (!/^https?:\/\//.test(url)) return null;
  try {
    return decodeURIComponent(new URL(url).pathname).replace(/^\//, '');
  } catch {
    return null;
  }
};

/** Parent prefix of an S3 key, including the trailing slash. */
export const parentPrefix = (key: string): string => {
  const lastSlash = key.lastIndexOf('/');
  return lastSlash === -1 ? '' : key.substring(0, lastSlash + 1);
};

/** What the database points at: the S3 keys, and the directories that hold them. */
interface References {
  referencedKeys: Set<string>;
  referencedDirs: Set<string>;
}

/**
 * Collect every DB-referenced cover-art URL (Release.coverArt,
 * FeaturedArtist.coverArt, Image.src), reduce each to an S3 key, then to its
 * parent directory. The returned set is every "referenced directory".
 */
export const collectReferencedDirs = async (
  database: Pick<ToolDatabase, 'find'>
): Promise<References> => {
  const [releases, featuredArtists, images] = await Promise.all([
    database.find('release', EVERY_ROW),
    database.find('featuredArtist', EVERY_ROW),
    database.find('image', EVERY_ROW),
  ]);
  const urls = [
    ...releases.map(({ coverArt }) => coverArt),
    ...featuredArtists.map(({ coverArt }) => coverArt),
    ...images.map(({ src }) => src),
  ];
  const keys = urls.flatMap((url) => extractS3KeyFromUrl(url) || []);
  return {
    referencedKeys: new Set(keys),
    referencedDirs: new Set(keys.map(parentPrefix).filter((directory) => directory !== '')),
  };
};
