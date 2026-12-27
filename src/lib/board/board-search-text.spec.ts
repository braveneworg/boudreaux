/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardSearchText } from './board-search-text';

describe('boardSearchText', () => {
  it.each([
    ['as it was typed', 'flexi', 'flexi'],
    ['without the space around it', '  flexi discs ', 'flexi discs'],
    ['without the @ of a username', '@ann', 'ann'],
    ['without the # of a tag, nor the space after it', ' # flexi', 'flexi'],
    ['with a # that is inside it', 'press #2', 'press #2'],
    ['as nothing, when it is a sigil alone', '#', ''],
  ])('is a search %s', (_how, typed, text) => {
    expect(boardSearchText(typed)).toBe(text);
  });
});
