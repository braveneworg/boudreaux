/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The orders the public artist reads apply after reading: none of them can
 * be sorted in the database (see `ArtistRepository.listListed`).
 */

import {
  summarizeListedReleases,
  type SummarizableReleaseRow,
} from '@/lib/utils/artist-release-credits';
import { getArtistDisplayName, type ArtistNameFields } from '@/lib/utils/get-artist-display-name';

/** What the newest order reads of an artist: its name, release joins and live videos. */
type RankedArtist = ArtistNameFields & {
  releases: SummarizableReleaseRow[];
  videoArtists: Array<{ video: { releasedOn: Date | null } }>;
};

/** Epoch millis of a video's release date; an undated video sorts last. */
const videoReleasedTime = ({ releasedOn }: { releasedOn: Date | null }): number =>
  releasedOn?.getTime() ?? -Infinity;

/** A home search match's videos: newest release date first, ties by title. */
export const compareVideoCredits = (
  { video: a }: { video: { title: string; releasedOn: Date | null } },
  { video: b }: { video: { title: string; releasedOn: Date | null } }
): number => videoReleasedTime(b) - videoReleasedTime(a) || a.title.localeCompare(b.title);

/**
 * A–Z order for the artists index and the playlist "By artist" search: by the
 * name the artist is displayed under, ignoring letter case and accents, ties by
 * id so paging stays stable.
 */
export const compareByDisplayName = (
  a: ArtistNameFields & { id: string },
  b: ArtistNameFields & { id: string }
): number =>
  getArtistDisplayName(a).localeCompare(getArtistDisplayName(b), 'en', {
    sensitivity: 'base',
  }) || a.id.localeCompare(b.id);

/**
 * Epoch millis of an artist's newest work: the later of its newest listed
 * release and its newest live video. An artist with neither dated sorts last.
 */
const newestWorkTime = ({ releases, videoArtists }: RankedArtist): number =>
  Math.max(
    summarizeListedReleases(releases).newestRelease?.releasedOn.getTime() ?? -Infinity,
    ...videoArtists.map(({ video }) => videoReleasedTime(video))
  );

/**
 * Newest order for the artists index (ADR-0022): the artist with the latest
 * listed release or live video first, ties (and artists with nothing dated)
 * by display name.
 */
export const compareByNewest = (a: RankedArtist, b: RankedArtist): number =>
  newestWorkTime(b) - newestWorkTime(a) ||
  getArtistDisplayName(a).localeCompare(getArtistDisplayName(b));
