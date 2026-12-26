/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { ReleaseDigitalFormatFileRepository } from '@/lib/repositories/release-digital-format-file-repository';
import type { BoardPictureSongView } from '@/lib/types/domain/board-picture';
import { publicAlbumArtistName } from '@/lib/utils/artist-release-credits';
import { buildCdnUrl } from '@/lib/utils/cdn-url';

/**
 * The songs that play under pictures (ADR-0039), by track file id, as a
 * reader hears them. One that nobody may play now (its release was taken
 * down, or its file is gone) is left out, and its picture shows without it.
 */
export const boardPictureSongs = async (
  songFileIds: readonly string[]
): Promise<Map<string, BoardPictureSongView>> => {
  const ids = [...new Set(songFileIds)];
  if (ids.length === 0) {
    return new Map();
  }

  const files = await ReleaseDigitalFormatFileRepository.findPlayableByIds(ids);

  return new Map(
    files.map(({ id, title, fileName, s3Key, format }) => [
      id,
      {
        id,
        title: title ?? fileName,
        artistName: publicAlbumArtistName(
          format.release.artistReleases,
          ({ displayName, firstName, surname }) => displayName ?? `${firstName} ${surname}`
        ),
        url: buildCdnUrl(s3Key),
      },
    ])
  );
};
