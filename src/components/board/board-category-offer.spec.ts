/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOARD_CATEGORIES } from '@/lib/constants/board-categories';

import { boardCategoryOffer, boardCategoryPlace } from './board-category-offer';

import type { BoardCategoryOffer } from './board-category-offer';

/** A limit of more categories than the board has, so that none is past it. */
const PAST_THEM_ALL = BOARD_CATEGORIES.length + 1;

/** The labels of an offer, each list under its heading. */
const labelsOf = ({ groups }: BoardCategoryOffer): [string | null, string[]][] =>
  groups.map(({ heading, options }) => [heading, options.map(({ label }) => label)]);

describe('boardCategoryOffer', () => {
  it('lists General under no heading, then the others under theirs', () => {
    const offer = boardCategoryOffer({ archivedCategories: [], term: '', limit: PAST_THEM_ALL });

    expect(offer.groups.map(({ heading }) => heading)).toEqual([
      null,
      'Records',
      'Label',
      'Sound',
      'Making',
      'Live',
      'Video and art',
      'Talk',
    ]);
    expect(offer.groups.at(0)?.options).toEqual([{ value: 'GENERAL', label: 'General' }]);
    expect(offer.groups.flatMap(({ options }) => options.map(({ value }) => value))).toEqual(
      BOARD_CATEGORIES
    );
    expect(offer.hasMore).toBe(false);
  });

  it('leaves out what is past the limit, and says that there is more', () => {
    const offer = boardCategoryOffer({ archivedCategories: [], term: '', limit: 10 });

    expect(labelsOf(offer)).toEqual([
      [null, ['General']],
      [
        'Records',
        [
          'New Releases',
          'Reissues',
          'Vinyl',
          'Tapes & CDs',
          'Downloads',
          'Record Stores',
          'Crate Digging',
        ],
      ],
      ['Label', ['Artist News', 'Collaborations']],
    ]);
    expect(offer.hasMore).toBe(true);
  });

  it('says there is no more when the limit is the number there are', () => {
    const offer = boardCategoryOffer({
      archivedCategories: [],
      term: '',
      limit: BOARD_CATEGORIES.length,
    });

    expect(offer.groups.flatMap(({ options }) => options)).toHaveLength(BOARD_CATEGORIES.length);
    expect(offer.hasMore).toBe(false);
  });

  it('leaves out a category a moderator archived', () => {
    const offer = boardCategoryOffer({
      archivedCategories: ['FESTIVALS'],
      term: '',
      limit: PAST_THEM_ALL,
    });

    expect(labelsOf(offer)).toContainEqual(['Live', ['Live Shows', 'Tour Dates', 'House Shows']]);
  });

  it('leaves out a heading that has no category left', () => {
    const offer = boardCategoryOffer({
      archivedCategories: ['REVIEWS', 'INTERVIEWS', 'RADIO_AND_CHARTS'],
      term: '',
      limit: PAST_THEM_ALL,
    });

    expect(offer.groups.map(({ heading }) => heading)).toEqual([
      null,
      'Records',
      'Label',
      'Sound',
      'Making',
      'Live',
      'Video and art',
    ]);
  });

  it('keeps the categories whose label holds the term', () => {
    const offer = boardCategoryOffer({
      archivedCategories: [],
      term: 'punk',
      limit: PAST_THEM_ALL,
    });

    expect(labelsOf(offer)).toEqual([['Sound', ['Folk Punk', 'Punk Rock']]]);
    expect(offer.hasMore).toBe(false);
  });

  it('reads the term as the board’s search does', () => {
    const offer = boardCategoryOffer({
      archivedCategories: [],
      term: '  TAPES and cds ',
      limit: PAST_THEM_ALL,
    });

    expect(labelsOf(offer)).toEqual([['Records', ['Tapes & CDs']]]);
  });

  it('keeps an archived category out of what a term finds', () => {
    const offer = boardCategoryOffer({
      archivedCategories: ['PUNK_ROCK'],
      term: 'punk',
      limit: PAST_THEM_ALL,
    });

    expect(labelsOf(offer)).toEqual([['Sound', ['Folk Punk']]]);
  });

  it('takes a term of spaces alone as no term', () => {
    const offer = boardCategoryOffer({ archivedCategories: [], term: '   ', limit: PAST_THEM_ALL });

    expect(offer.groups.flatMap(({ options }) => options)).toHaveLength(BOARD_CATEGORIES.length);
  });

  it('offers nothing for a term no label holds', () => {
    const offer = boardCategoryOffer({ archivedCategories: [], term: 'zzz', limit: PAST_THEM_ALL });

    expect(offer).toEqual({ groups: [], hasMore: false });
  });

  it('counts the limit over what the term found', () => {
    // Two labels hold "sho", Live Shows and House Shows; General is not one of them.
    const offer = boardCategoryOffer({ archivedCategories: [], term: 'sho', limit: 1 });

    expect(labelsOf(offer)).toEqual([['Live', ['Live Shows']]]);
    expect(offer.hasMore).toBe(true);
  });
});

describe('boardCategoryPlace', () => {
  it('counts General as the first', () => {
    expect(boardCategoryPlace({ archivedCategories: [], category: 'GENERAL' })).toBe(1);
  });

  it('counts a category from the top of the list, across the headings', () => {
    expect(boardCategoryPlace({ archivedCategories: [], category: 'FOLK_PUNK' })).toBe(21);
  });

  it('counts the last category as the number there are', () => {
    expect(boardCategoryPlace({ archivedCategories: [], category: 'RADIO_AND_CHARTS' })).toBe(
      BOARD_CATEGORIES.length
    );
  });

  it('does not count an archived category that stands before it', () => {
    expect(boardCategoryPlace({ archivedCategories: ['MERCH'], category: 'FOLK_PUNK' })).toBe(20);
  });

  it('gives an archived category no place', () => {
    expect(boardCategoryPlace({ archivedCategories: ['MERCH'], category: 'MERCH' })).toBe(0);
  });
});
