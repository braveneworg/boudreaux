/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  BOARD_ACCENTS,
  BOARD_CATEGORIES,
  BOARD_CATEGORY_OPTIONS,
  BOARD_TAG_MAX,
  boardAccentAt,
  boardCategoriesMatching,
  boardCategoryLabel,
  normalizeBoardTag,
  toBoardAccent,
  toBoardCategory,
  toBoardOwnVote,
} from './board';

describe('board constants', () => {
  describe('BOARD_CATEGORY_OPTIONS', () => {
    it('gives every category exactly one option', () => {
      expect(BOARD_CATEGORY_OPTIONS.map(({ value }) => value).sort()).toEqual(
        [...BOARD_CATEGORIES].sort()
      );
    });
  });

  describe('boardCategoryLabel', () => {
    it('answers the label a category shows', () => {
      expect(boardCategoryLabel('RECORDS')).toBe('Records');
    });
  });

  describe('toBoardCategory', () => {
    it('keeps a category the board has', () => {
      expect(toBoardCategory('RECORDS')).toBe('RECORDS');
    });

    it('reads one the board does not have as General', () => {
      expect(toBoardCategory('POTTERY')).toBe('GENERAL');
    });
  });

  describe('boardCategoriesMatching', () => {
    it('finds the categories whose label contains the term, whatever the case', () => {
      expect(boardCategoriesMatching('REC')).toEqual(['RECORDS']);
    });

    it('finds every category a short term is part of', () => {
      expect(boardCategoriesMatching('ea')).toEqual(['RELEASES', 'GEAR']);
    });

    it('finds nothing for a term no label contains', () => {
      expect(boardCategoriesMatching('polka')).toEqual([]);
    });

    it('finds nothing for a blank term', () => {
      expect(boardCategoriesMatching('   ')).toEqual([]);
    });
  });

  describe('boardAccentAt', () => {
    it('gives the first topic the first accent', () => {
      expect(boardAccentAt(0)).toBe('yellow');
    });

    it('gives the next topic the next accent', () => {
      expect(boardAccentAt(1)).toBe('pink');
    });

    it('starts the rotation again once every accent is used', () => {
      expect(boardAccentAt(BOARD_ACCENTS.length)).toBe('yellow');
    });
  });

  describe('toBoardAccent', () => {
    it('keeps a stored accent that is one of the rotation', () => {
      expect(toBoardAccent('orchid')).toBe('orchid');
    });

    it('reads anything else as the first accent', () => {
      expect(toBoardAccent('chartreuse')).toBe('yellow');
    });
  });

  describe('normalizeBoardTag', () => {
    it('lower-cases a tag and drops its leading hash', () => {
      expect(normalizeBoardTag('#Vinyl')).toBe('vinyl');
    });

    it('joins words with a single hyphen', () => {
      expect(normalizeBoardTag('  merch   table!! ')).toBe('merch-table');
    });

    it('answers an empty string for a tag with no letters or digits', () => {
      expect(normalizeBoardTag('#!?')).toBe('');
    });

    it('cuts a long tag at the limit without leaving a trailing hyphen', () => {
      const long = `${'a'.repeat(BOARD_TAG_MAX - 1)} bcd`;

      expect(normalizeBoardTag(long)).toBe('a'.repeat(BOARD_TAG_MAX - 1));
    });
  });

  describe('toBoardOwnVote', () => {
    it.each([
      [1, 1],
      [-1, -1],
      [0, 0],
    ])('keeps a stored %i as the vote it is', (stored, vote) => {
      expect(toBoardOwnVote(stored)).toBe(vote);
    });

    it.each([2, -3, 0.5, Number.NaN])('takes a stored %d, which is no vote, for none', (stored) => {
      expect(toBoardOwnVote(stored)).toBe(0);
    });
  });
});
