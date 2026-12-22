/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { PLACEHOLDER_COVER_ART } from './seeded-rows';
import { database } from '../e2e-database';

/** Store what the public artists index lists beside the E2E Artist. */
export const seedRoster = async (e2eArtistId: string): Promise<void> => {
  // Artists-index fixtures (ADR-0007: the index lists only artists directly
  // credited on a published release). Without these rows the seed has exactly
  // ONE listed artist, so the index specs could not exercise search, band
  // lines, the newest-release sort, or a second page.
  //
  // E2E Band: a listed band whose only member is E2E Artist, with one
  // published, format-less single (no player ever sees it). Exercises the
  // "Formed 2010" year, genre search ("Punk"), and the newest sort (2025 beats E2E Artist's 2024 release,
  // but not the live E2E Video Alpha credited to E2E Artist — ADR-0022).
  // createdAt is pinned far in the past so the band never becomes the admin
  // list's first row (the bio-generation spec regenerates that artist).
  const e2eBand = await database.create('artist', {
    firstName: 'E2E',
    surname: 'Band',
    slug: 'e2e-band',
    displayName: 'E2E Band',
    publishedOn: new Date(),
    formedOn: new Date('2010-01-01'),
    genres: 'punk',
    createdAt: new Date('2019-06-01T00:00:00Z'),
  });
  const e2eBandSingle = await database.create('release', {
    title: 'E2E Band Single',
    releasedOn: new Date('2025-01-01'),
    coverArt: PLACEHOLDER_COVER_ART,
    publishedAt: new Date(),
  });
  await database.create('artistRelease', { artistId: e2eBand.id, releaseId: e2eBandSingle.id });
  await database.create('artistMember', { artistId: e2eBand.id, memberId: e2eArtistId });

  // 25 roster artists sharing one published, format-less compilation so the
  // public index has a second page (A–Z page 1 = E2E Artist, E2E Band,
  // E2E Roster 01–22; page 2 = Roster 23–25, the artist no longer on the
  // label and the composed-name artist, both below). createdAt is pinned in
  // the past for the same admin-list reason as the band.
  const rosterNumbers = Array.from({ length: 25 }, (_, index) =>
    String(index + 1).padStart(2, '0')
  );
  const rosterArtists = await database.createMany(
    'artist',
    rosterNumbers.map((nn) => ({
      firstName: 'E2E',
      surname: `Roster ${nn}`,
      slug: `e2e-roster-${nn}`,
      displayName: `E2E Roster ${nn}`,
      publishedOn: new Date(),
      createdAt: new Date('2019-01-01T00:00:00Z'),
    }))
  );
  const rosterCompilation = await database.create('release', {
    title: 'E2E Roster Compilation',
    releasedOn: new Date('2000-01-01'),
    coverArt: PLACEHOLDER_COVER_ART,
    publishedAt: new Date(),
  });
  await database.createMany(
    'artistRelease',
    rosterArtists.map(({ id }) => ({ artistId: id, releaseId: rosterCompilation.id }))
  );

  // Composed-name artist: NO stored displayName, so the index shows the name
  // built from the parts — "Prof. Quillon M. Tokensmith Jr." — which no
  // single field contains. Exercises token search: picking the suggestion
  // (which types that composed name) and multi-word typed queries must still
  // find them. Credited on the roster compilation so no release count moves.
  // Also pins the A–Z order: the composed name files under P, the LAST row of
  // the index — a database sort on the null displayName would put it first.
  const composedNameArtist = await database.create('artist', {
    title: 'Prof.',
    firstName: 'Quillon',
    middleName: 'Marlowe',
    surname: 'Tokensmith',
    suffix: 'Jr.',
    slug: 'e2e-composed-name',
    publishedOn: new Date(),
    createdAt: new Date('2019-01-01T00:00:00Z'),
  });
  await database.create('artistRelease', {
    artistId: composedNameArtist.id,
    releaseId: rosterCompilation.id,
  });

  // An artist no longer on the label: published and credited on a listed
  // release, with a recorded departure date. Whether an artist is still on
  // the label decides nothing (ADR-0016), so the index lists it like any
  // other. The name files after every "E2E Roster" row and before the
  // composed name, so page 1, the first card and the last card above stay
  // as they are. Credited on the roster compilation so no release count
  // moves; createdAt pinned in the past for the same admin-list reason as
  // the band.
  const departedArtist = await database.create('artist', {
    firstName: 'E2E',
    surname: 'Standing',
    slug: 'e2e-standing',
    displayName: 'E2E Standing',
    publishedOn: new Date(),
    deactivatedAt: new Date('2023-06-01T00:00:00Z'),
    createdAt: new Date('2019-01-01T00:00:00Z'),
  });
  await database.create('artistRelease', {
    artistId: departedArtist.id,
    releaseId: rosterCompilation.id,
  });
};
