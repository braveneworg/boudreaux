/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { ExtractedAudioMetadata, ExtractedTrackMetadata } from './types';

/**
 * The file type and extension of each picture type the cover upload takes.
 * `image/jpg` is not a registered type, but taggers write it for a JPEG.
 */
const COVER_FILE_TYPES = new Map([
  ['image/jpeg', { type: 'image/jpeg', extension: 'jpg' }],
  ['image/jpg', { type: 'image/jpeg', extension: 'jpg' }],
  ['image/png', { type: 'image/png', extension: 'png' }],
  ['image/webp', { type: 'image/webp', extension: 'webp' }],
  ['image/gif', { type: 'image/gif', extension: 'gif' }],
]);

/**
 * The picture an MP3 carries, as the file a cover upload sends: `cover.<ext>`
 * for a type the upload takes. Any other picture keeps its own type and gets
 * no extension, and the upload refuses it by that type. A picture with no
 * bytes is no cover.
 */
const embeddedCoverOf = (
  picture: { data: Uint8Array; format: string } | undefined
): File | undefined => {
  if (!picture || picture.data.length === 0) return undefined;
  const format = picture.format.toLowerCase();
  const known = COVER_FILE_TYPES.get(format);
  // Copied: the parser's bytes may sit on a buffer a `File` cannot take.
  const bytes = Uint8Array.from(picture.data);
  return known
    ? new File([bytes], `cover.${known.extension}`, { type: known.type })
    : new File([bytes], 'cover', { type: format });
};

/**
 * Extract album-level audio metadata from an MP3 (or similar) file using
 * music-metadata. Best-effort: any error is swallowed and an empty object
 * is returned.
 */
export const extractAudioMetadata = async (file: File): Promise<ExtractedAudioMetadata> => {
  const out: ExtractedAudioMetadata = {};
  try {
    const { parseBlob } = await import('music-metadata');
    const parsedMeta = await parseBlob(file);
    const { common } = parsedMeta;
    if (common.album) out.album = common.album;
    if (common.artist) out.artist = common.artist;
    if (common.albumartist) out.albumArtist = common.albumartist;
    if (common.year) out.year = common.year;
    if (common.label?.[0]) out.label = common.label[0];
    const embeddedCover = embeddedCoverOf(common.picture?.[0]);
    if (embeddedCover) out.embeddedCover = embeddedCover;
  } catch {
    // Best-effort: not all formats expose ID3-style metadata.
  }
  return out;
};

/**
 * Extract per-track metadata (title, duration) from an audio file. Best-effort.
 */
export const extractTrackMetadata = async (file: File): Promise<ExtractedTrackMetadata> => {
  try {
    const { parseBlob } = await import('music-metadata');
    const parsedTrack = await parseBlob(file);
    return {
      title: parsedTrack.common.title,
      duration: parsedTrack.format.duration ? Math.round(parsedTrack.format.duration) : undefined,
    };
  } catch {
    return {};
  }
};
