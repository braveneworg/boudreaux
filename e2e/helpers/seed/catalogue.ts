/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { Row } from '@/lib/repositories/_internal/stored-rows';

import { PLACEHOLDER_COVER_ART } from './seeded-rows';
import { database } from '../e2e-database';

import type { NewRow } from '../../../scripts/database/open-database';

/** The E2E Artist and the three albums it plays on. */
export interface SeededCatalogue {
  artist: Row<'artist'>;
  albumOne: Row<'release'>;
  albumTwo: Row<'release'>;
  albumThree: Row<'release'>;
}

/** The artists and releases the multi-select specs pick from. */
const seedSelectable = async (): Promise<void> => {
  await database.createMany(
    'artist',
    ['One', 'Two', 'Three'].map((number) => ({
      firstName: 'Test',
      surname: `Artist ${number}`,
      slug: `test-artist-${number.toLowerCase()}`,
      displayName: `Test Artist ${number}`,
      publishedOn: new Date(),
    }))
  );
  await database.createMany('release', [
    {
      title: 'Test Release Alpha',
      releasedOn: new Date('2024-01-15'),
      coverArt: PLACEHOLDER_COVER_ART,
    },
    {
      title: 'Test Release Beta',
      releasedOn: new Date('2024-06-15'),
      coverArt: PLACEHOLDER_COVER_ART,
    },
  ]);
};

/**
 * The long bio carries an inline link (rendered as a Next Link, nofollow)
 * and a CDN <img> (rendered as a Next Image with `_w{width}` variant srcset),
 * so the bio page exercises the BioHtml renderer end to end. It links E2E
 * Album One twice: as a release deep link, which opens the listening modal in
 * place, and in the old `/releases/<id>` form that older stored bios may
 * still hold. The link texts leave the album title out, so the page's other
 * `E2E Album One` locators stay unambiguous.
 */
const seedLongBio = (artistId: string, albumOneId: string): Promise<void> =>
  database.update(
    'artist',
    { _id: artistId },
    {
      bio:
        '<p><strong>E2E Artist</strong> makes immersive soundscapes.</p>' +
        '<p>Seeded long bio with an <a href="https://en.wikipedia.org/wiki/Music">inline link</a> for the full bio page.</p>' +
        `<p>Hear <a href="/releases?artist=e2e-artist&amp;release=${albumOneId}">the first album</a> right here, or see the <a href="/releases/${albumOneId}">old album page</a>.</p>` +
        '<p><img src="https://cdn.fakefourrecords.com/media/artists/e2e-artist/bio/inline.jpg" alt="E2E inline bio image" width="1200" height="800"></p>',
    }
  );

/** The artist most public specs open, with a bio, its images and a link. */
const seedE2eArtist = async (): Promise<Row<'artist'>> => {
  const e2eArtist = await database.create('artist', {
    firstName: 'E2E',
    surname: 'Artist',
    slug: 'e2e-artist',
    displayName: 'E2E Artist',
    publishedOn: new Date(),
    shortBio: 'E2E Artist is a genre-blurring act seeded for end-to-end tests.',
    genres: 'experimental,electronic',
    bioModel: 'fake/deterministic',
    bioGeneratedAt: new Date(),
  });
  // Two bio images: the job's suggestion (isPrimary) and a human's
  // chosen display image (displayOrder, custom). The public artist page
  // and index card must show the chosen one, not the suggested one
  // (ADR-0008); the bio page gallery still shows both.
  await database.createMany('artistBioImage', [
    {
      artistId: e2eArtist.id,
      url: 'https://picsum.photos/seed/e2e-bio/1200/800',
      thumbnailUrl: 'https://picsum.photos/seed/e2e-bio/400/300',
      title: 'E2E Artist portrait',
      isPrimary: true,
      sortOrder: 0,
    },
    {
      artistId: e2eArtist.id,
      url: 'https://picsum.photos/seed/e2e-bio-chosen/1200/800',
      thumbnailUrl: 'https://picsum.photos/seed/e2e-bio-chosen/400/300',
      title: 'E2E Artist chosen portrait',
      alt: 'E2E Artist chosen portrait',
      isPrimary: false,
      origin: 'custom',
      displayOrder: 0,
      sortOrder: 1,
    },
  ]);
  await database.create('artistBioLink', {
    artistId: e2eArtist.id,
    label: 'Wikipedia',
    url: 'https://en.wikipedia.org/wiki/Music',
    kind: 'wikipedia',
    sortOrder: 0,
  });
  return e2eArtist;
};

const albumRow = (title: string, releasedOn: string): NewRow<'release'> => ({
  title,
  releasedOn: new Date(releasedOn),
  coverArt: PLACEHOLDER_COVER_ART,
  publishedAt: new Date(),
});

/** Store the artists and releases most specs read. */
export const seedCatalogue = async (): Promise<SeededCatalogue> => {
  await seedSelectable();
  const artist = await seedE2eArtist();
  const [albumOne, albumTwo, albumThree] = await database.createMany('release', [
    {
      ...albumRow('E2E Album One', '2024-03-01'),
      suggestedPrice: 799,
      // What the listing row's info column shows. Neither text holds the
      // title: an unscoped getByText('E2E Album One') elsewhere would then
      // match twice.
      description: 'Pressed loud and mastered hot for the E2E stacks.',
      notes: ['Hand-numbered edition of 300.', 'Ships with a risograph insert.'],
      catalogNumber: 'E2E-001',
      formats: ['MP3_320KBPS', 'VINYL_12_INCH'],
    },
    albumRow('E2E Album Two', '2024-06-01'),
    albumRow('E2E Album Three', '2024-09-01'),
  ]);
  await database.createMany(
    'artistRelease',
    [albumOne, albumTwo, albumThree].map(({ id }) => ({ artistId: artist.id, releaseId: id }))
  );
  await seedLongBio(artist.id, albumOne.id);
  return { artist, albumOne, albumTwo, albumThree };
};
