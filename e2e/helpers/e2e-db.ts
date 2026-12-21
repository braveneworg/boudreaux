/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { database } from './e2e-database';

/**
 * Hard-delete a spec-created video, then the rows that reference it: the
 * enrichment suggestions and the artist/producer join rows. The specs that edit
 * or upload a video call it in their cleanup, so the transient row never
 * survives to poison seed-derived count assertions in sibling specs.
 *
 * A save's background work can write a suggestion or an artist link at any
 * moment, so the rows are removed by the video's id even when the video is
 * gone. A row written after this returns stays behind, so a spec that also
 * deletes the artist waits for the link first.
 */
export const deleteVideoCascade = async (videoId: string): Promise<void> => {
  await database.purge('video', { _id: videoId });
  await database.purge('videoEnrichmentSuggestion', { videoId });
  await database.purge('videoArtist', { videoId });
  await database.purge('videoProducer', { videoId });
};

/**
 * Clear a seeded video's `posterUrl` back to the null the seed writes. Used by
 * the poster-select spec in a `finally` so the pick it persists never survives
 * the test: reruns start from "nothing checked" again and any sibling spec
 * reading the row sees seeded state.
 */
export const resetVideoPosterUrl = async (videoId: string): Promise<void> => {
  await database.update('video', { _id: videoId }, { posterUrl: null });
};

/**
 * Hard-delete a spec-created Artist shell — but only when it has no remaining
 * VideoArtist join rows. Guards against accidentally removing a shell that a
 * parallel spec or seed row still references. Safe to call even if the artist
 * was never created (no-op when not found).
 */
export const deleteUnlinkedArtistByDisplayName = async (displayName: string): Promise<void> => {
  const artists = await database.find('artist', { displayName });
  for (const { id: artistId } of artists) {
    const linkedCount = await database.count('videoArtist', { artistId });
    if (linkedCount === 0) {
      await database.remove('artist', { _id: artistId });
    }
  }
};

/** The text fields of a featured artist the edit form can clear. */
export interface FeaturedArtistText {
  displayName: string | null;
  description: string | null;
}

/**
 * Create an unpublished featured artist on the seeded E2E Album One (and its
 * MP3 format, so the edit form can save), for a spec that edits it. It sorts
 * after the seeded spotlight (`position` 999) and is never published, so the
 * admin list's first row and the home grid stay the seeded ones while it
 * exists. It credits no artists, so deleting it leaves no id behind on a
 * seeded artist. Delete it by the returned id with {@link deleteFeaturedArtist}.
 */
export const createEditableFeaturedArtist = async ({
  displayName,
  description,
}: {
  displayName: string;
  description: string;
}): Promise<string> => {
  const release = await database.get('release', { title: 'E2E Album One' });
  const format = await database.get('releaseDigitalFormat', {
    releaseId: release.id,
    formatType: 'MP3_320KBPS',
  });
  const created = await database.create('featuredArtist', {
    displayName,
    description,
    position: 999,
    featuredOn: new Date('2020-01-01T00:00:00.000Z'),
    releaseId: release.id,
    digitalFormatId: format.id,
  });
  return created.id;
};

/** Read the clearable text fields of one featured artist, or `null` when it is gone. */
export const readFeaturedArtistText = async (id: string): Promise<FeaturedArtistText | null> => {
  const found = await database.findOne('featuredArtist', { _id: id });
  return found && { displayName: found.displayName, description: found.description };
};

/**
 * Hard-delete one spec-created featured artist by id. No row, no error: a
 * test that bailed before it existed does not mask its real failure.
 */
export const deleteFeaturedArtist = async (id: string): Promise<void> => {
  await database.purge('featuredArtist', { _id: id });
};
