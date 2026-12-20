/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { compareByDisplayName, compareByNewest, compareVideoCredits } from './artist-listing-order';

const LISTED = new Date('2020-01-01T00:00:00.000Z');

const named = (
  id: string,
  name: Partial<{ displayName: string; firstName: string; surname: string }>
) => ({
  id,
  displayName: name.displayName ?? null,
  firstName: name.firstName ?? '',
  middleName: null,
  surname: name.surname ?? '',
  title: null,
  suffix: null,
});

const release = (releasedOn: string, listed = true) => ({
  release: {
    id: releasedOn,
    title: releasedOn,
    releasedOn: new Date(releasedOn),
    publishedAt: listed ? LISTED : null,
    deletedOn: null,
  },
});

const ranked = (
  id: string,
  works: { releases?: Array<ReturnType<typeof release>>; videos?: Array<string | null> } = {}
) => ({
  ...named(id, { displayName: id }),
  releases: works.releases ?? [],
  videoArtists: (works.videos ?? []).map((releasedOn) => ({
    video: { releasedOn: releasedOn === null ? null : new Date(releasedOn) },
  })),
});

const idsOf = (artists: Array<{ id: string }>): string[] => artists.map(({ id }) => id);

describe('compareByDisplayName', () => {
  it('sorts an artist with no stored display name by the name composed from its parts', () => {
    const artists = [
      named('1', { displayName: 'Zed' }),
      named('2', { firstName: 'Abe', surname: 'Lincoln' }),
    ];

    expect(idsOf([...artists].sort(compareByDisplayName))).toEqual(['2', '1']);
  });

  // Compared case-sensitively, 'same' sorts before 'Same'.
  it('ignores letter case, so names that differ only in case tie', () => {
    const artists = [named('b', { displayName: 'same' }), named('a', { displayName: 'Same' })];

    expect(idsOf([...artists].sort(compareByDisplayName))).toEqual(['a', 'b']);
  });

  it('breaks a tie by id so pages never reshuffle', () => {
    const artists = [named('b', { displayName: 'Same' }), named('a', { displayName: 'same' })];

    expect(idsOf([...artists].sort(compareByDisplayName))).toEqual(['a', 'b']);
  });
});

describe('compareByNewest', () => {
  const sorted = (artists: Array<ReturnType<typeof ranked>>): string[] =>
    idsOf([...artists].sort(compareByNewest));

  it('ranks by the newest listed release, newest first', () => {
    expect(
      sorted([
        ranked('old', { releases: [release('2001-01-01')] }),
        ranked('new', { releases: [release('2024-01-01')] }),
      ])
    ).toEqual(['new', 'old']);
  });

  it('ranks an artist by the newer of its newest listed release and newest live video', () => {
    expect(
      sorted([
        ranked('release', { releases: [release('2020-01-01')] }),
        ranked('both', { releases: [release('2010-01-01')], videos: ['2023-01-01'] }),
      ])
    ).toEqual(['both', 'release']);
  });

  it('ranks an artist with only videos by its newest live video', () => {
    expect(
      sorted([
        ranked('release', { releases: [release('2020-01-01')] }),
        ranked('video', { videos: ['2022-01-01'] }),
      ])
    ).toEqual(['video', 'release']);
  });

  it('ignores an unlisted release', () => {
    expect(
      sorted([
        ranked('listed', { releases: [release('2020-01-01')] }),
        ranked('unlisted', { releases: [release('2030-01-01', false), release('2010-01-01')] }),
      ])
    ).toEqual(['listed', 'unlisted']);
  });

  it('sorts last an artist with nothing dated, an undated video included', () => {
    expect(
      sorted([
        ranked('nothing'),
        ranked('undated', { videos: [null] }),
        ranked('dated', { releases: [release('2000-01-01')] }),
      ])
    ).toEqual(['dated', 'nothing', 'undated']);
  });

  it('breaks a tie by display name', () => {
    expect(
      sorted([
        ranked('b', { releases: [release('2020-01-01')] }),
        ranked('a', { releases: [release('2020-01-01')] }),
      ])
    ).toEqual(['a', 'b']);
  });
});

describe('compareVideoCredits', () => {
  const credit = (title: string, releasedOn: string | null) => ({
    video: { title, releasedOn: releasedOn === null ? null : new Date(releasedOn) },
  });

  it('orders videos newest first, ties by title, undated last', () => {
    const credits = [
      credit('undated', null),
      credit('b-old', '2020-01-01'),
      credit('new', '2024-01-01'),
      credit('a-old', '2020-01-01'),
    ];

    expect([...credits].sort(compareVideoCredits).map(({ video }) => video.title)).toEqual([
      'new',
      'a-old',
      'b-old',
      'undated',
    ]);
  });
});
