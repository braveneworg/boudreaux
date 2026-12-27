/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  BOARD_CATEGORIES,
  BOARD_CATEGORY_GROUPS,
  BOARD_CATEGORY_OPTIONS,
  BOARD_RETIRED_CATEGORIES,
  boardCategoriesMatching,
  boardCategoryLabel,
  toBoardCategory,
} from './board-categories';

// The names the label's owner chose on 2026-12-27, under the headings they came in.
const CHOSEN = {
  Records: 'New Releases, Reissues, Vinyl, Tapes & CDs, Downloads, Record Stores, Crate Digging',
  Label: 'Artist News, Collaborations, Side Projects, Label News, Label History, New Haven, Merch',
  Sound:
    'Progressive Hip-Hop, Indie Rap, Underground Hip-Hop, Instrumentals, Experimental, Folk Punk, Punk Rock, Art Pop, Electronic',
  Making: 'Songwriting, Lyrics, Beats, Sampling, Drums, Home Recording, Instruments',
  Live: 'Live Shows, Tour Dates, House Shows, Festivals',
  'Video and art':
    'Music Videos, Live Videos, Album Art, Posters & Flyers, Photography, Zines & Print',
  Talk: 'Reviews, Interviews, Radio & Charts',
};

describe('board categories', () => {
  it('are the names the owner chose, under their headings', () => {
    const named = BOARD_CATEGORY_GROUPS.map(({ name, options }) => [
      name,
      options.map(({ label }) => label).join(', '),
    ]);

    expect(Object.fromEntries(named)).toEqual(CHOSEN);
  });

  it('are General, then every other one', () => {
    expect(BOARD_CATEGORY_OPTIONS.map(({ label }) => label)).toEqual([
      'General',
      ...Object.values(CHOSEN).flatMap((names) => names.split(', ')),
    ]);
  });

  it('are 44, each stored under a name of its own', () => {
    expect(new Set(BOARD_CATEGORIES).size).toBe(44);
  });
});

describe('boardCategoryLabel', () => {
  it('answers the label a category shows', () => {
    expect(boardCategoryLabel('TAPES_AND_CDS')).toBe('Tapes & CDs');
  });
});

describe('toBoardCategory', () => {
  it('keeps a category the board has', () => {
    expect(toBoardCategory('VINYL')).toBe('VINYL');
  });

  // Topics are still stored with these, so none may come to mean something else.
  it.each(['RECORDS', 'RELEASES', 'SHOWS', 'GEAR', 'WRITING', 'ZINES', 'ART', 'TRADES', 'LABEL'])(
    'reads %s, which the board no longer has, as General',
    (retired) => {
      expect(BOARD_RETIRED_CATEGORIES).toContain(retired);
      expect(toBoardCategory(retired)).toBe('GENERAL');
    }
  );

  it('reads one it never had as General', () => {
    expect(toBoardCategory('POTTERY')).toBe('GENERAL');
  });
});

describe('boardCategoriesMatching', () => {
  it('finds the categories whose label contains the term, whatever the case', () => {
    expect(boardCategoriesMatching('VINY')).toEqual(['VINYL']);
  });

  it('finds every category a short term is part of', () => {
    expect(boardCategoriesMatching('hip-hop')).toEqual([
      'PROGRESSIVE_HIP_HOP',
      'UNDERGROUND_HIP_HOP',
    ]);
  });

  it.each([
    ['hip hop', ['PROGRESSIVE_HIP_HOP', 'UNDERGROUND_HIP_HOP']],
    ['tapes and cds', ['TAPES_AND_CDS']],
    ['radio & ch', ['RADIO_AND_CHARTS']],
  ])('finds what %s names, however its signs are typed', (term, found) => {
    expect(boardCategoriesMatching(term)).toEqual(found);
  });

  it('finds nothing for a term of signs alone', () => {
    expect(boardCategoriesMatching(' - ')).toEqual([]);
  });

  it('finds nothing for a term no label contains', () => {
    expect(boardCategoriesMatching('polka')).toEqual([]);
  });

  it('finds nothing for a blank term', () => {
    expect(boardCategoriesMatching('   ')).toEqual([]);
  });
});
