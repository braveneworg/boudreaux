/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  BIO_CUSTOM_MEDIA_ARTIST_ID,
  BIO_FILTER_INSERT_ARTIST_ID,
  BIO_PALETTE_ARTIST_ID,
  PLACEHOLDER_COVER_ART,
} from './seeded-rows';
import { database } from '../e2e-database';

/**
 * Insert one extra ArtistBioLink row for the bio-palette artist. The palette
 * delete spec creates its own uniquely-labelled row per run (and per retry)
 * so deleting it can never race the shared seeded rows other tests assert on.
 */
export const createBioPaletteLinkRow = async (label: string): Promise<void> => {
  await database.create('artistBioLink', {
    artistId: BIO_PALETTE_ARTIST_ID,
    label,
    url: 'https://example.com/e2e-doomed-link',
    kind: 'other',
    sortOrder: 99,
  });
};

/**
 * Insert one extra ArtistBioImage row for the bio-palette artist, with alt
 * text so it is eligible as a display image. The display-image spec creates
 * its own uniquely-titled row per run (and per retry) so choosing and
 * un-choosing it never races the shared seeded rows other tests assert on.
 * The thumbnail is a data URL so the manager tile (rendered `unoptimized`)
 * always loads.
 */
export const createBioPaletteImageRow = async (title: string, alt: string): Promise<void> => {
  await database.create('artistBioImage', {
    artistId: BIO_PALETTE_ARTIST_ID,
    url: `https://cdn.fakefourrecords.com/media/artists/e2e-bio-palette/bio/${title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}.jpg`,
    thumbnailUrl: PLACEHOLDER_COVER_ART,
    title,
    alt,
    attribution: 'E2E display attribution',
    origin: 'generated',
    sortOrder: 99,
  });
};

/** Store the artists the admin bio specs edit, one each so that they never meet. */
export const seedBioArtists = async (): Promise<void> => {
  // Dedicated artist for the admin bio palette / figure specs
  // (admin-bio-palettes.spec.ts). bioStatus 'succeeded' + persisted rows make
  // the palettes render on load without running a generation. createdAt is
  // pinned far in the past so this artist sorts LAST in the admin list
  // (createdAt desc) — the bio-generation spec regenerates the FIRST listed
  // artist, which must never be this one (regeneration replaces the palette
  // rows). Left unpublished so public artist pages are untouched. The
  // ArtistBioImage row feeds both the discovered-images palette and the bio
  // editors' insert-image picker library (the picker sources bioImages after
  // the cutover); its thumbnail is a data URL so the palette thumb (rendered
  // `unoptimized`) always loads.
  await database.create('artist', {
    _id: BIO_PALETTE_ARTIST_ID,
    firstName: 'E2E',
    surname: 'Palette',
    slug: 'e2e-bio-palette-artist',
    displayName: 'E2E Palette Artist',
    createdAt: new Date('2020-01-01T00:00:00Z'),
    bioStatus: 'succeeded',
    bioModel: 'fake/deterministic',
    bioGeneratedAt: new Date(),
    shortBio: 'E2E Palette Artist is seeded for the bio palette specs.',
    // The inline link feeds the link BubbleMenu (Edit/Unlink) spec.
    bio:
      '<p>Seeded bio with an ' +
      '<a href="https://en.wikipedia.org/wiki/Music">E2E bubble link</a>' +
      ' for the bubble menu spec.</p>',
  });
  await database.create('artistBioImage', {
    artistId: BIO_PALETTE_ARTIST_ID,
    url: 'https://cdn.fakefourrecords.com/media/artists/e2e-bio-palette/bio/portrait.jpg',
    thumbnailUrl: PLACEHOLDER_COVER_ART,
    title: 'E2E palette portrait',
    attribution: 'E2E seeded attribution',
    isPrimary: true,
    sortOrder: 0,
  });
  await database.create('artistBioLink', {
    artistId: BIO_PALETTE_ARTIST_ID,
    label: 'E2E Wikipedia',
    url: 'https://en.wikipedia.org/wiki/Music',
    kind: 'wikipedia',
    sortOrder: 0,
  });

  // Dedicated artist for the filter/click-to-insert E2E spec
  // (admin/bio-media-palettes.spec.ts). No bioStatus means the palette
  // does not render on load; the spec triggers generation to get the
  // deterministic fixture rows (press link + cover image). createdAt is
  // pinned slightly after the palette artist so it consistently sorts last
  // and does not become the first artist in the admin list (which would
  // displace the artist the bio-generation spec targets). No releases are
  // linked, so the fixture produces exactly 2 links and 2 images.
  await database.create('artist', {
    _id: BIO_FILTER_INSERT_ARTIST_ID,
    firstName: 'E2E',
    surname: 'Bio Media',
    slug: 'e2e-bio-media-artist',
    displayName: 'E2E Bio Media Artist',
    createdAt: new Date('2020-01-02T00:00:00Z'),
  });

  // Dedicated artist for the custom-media-survives-regeneration E2E spec
  // (admin/bio-custom-media-survival.spec.ts). No bioStatus means the palette
  // does not render on load; the spec generates, adds a custom link, then
  // regenerates. createdAt is pinned to 2020-01-03 — after the other palette
  // artists — so it sorts last (admin list sorts createdAt desc → 2020-01-03
  // stays at the bottom) and never becomes the first artist in the admin list
  // (which the bio-generation spec targets). No releases are linked, so the
  // fixture produces exactly 2 links (Wikipedia + press) and 2 images (photo +
  // cover).
  await database.create('artist', {
    _id: BIO_CUSTOM_MEDIA_ARTIST_ID,
    firstName: 'E2E',
    surname: 'Custom Media',
    slug: 'e2e-bio-custom-media-artist',
    displayName: 'E2E Custom Media Artist',
    createdAt: new Date('2020-01-03T00:00:00Z'),
  });
};
