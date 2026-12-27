/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardArchivedPicksSchema } from './board-archive-wire-schema';

const stamp = { archivedAt: '2026-12-27T10:00:00.000Z', archivedBy: 'ann' };
const tag = { pick: { kind: 'tag', value: 'flexi' }, ...stamp };
const category = { pick: { kind: 'category', value: 'ALBUM_ART' }, ...stamp };

describe('boardArchivedPicksSchema', () => {
  it('takes the archived tags and categories', () => {
    expect(boardArchivedPicksSchema.parse([tag, category])).toEqual([tag, category]);
  });

  // One it refused would take the whole list with it, the tags too.
  it('leaves out a category only a newer version has', () => {
    const newer = { pick: { kind: 'category', value: 'POTTERY' }, ...stamp };

    expect(boardArchivedPicksSchema.parse([tag, newer])).toEqual([tag]);
  });

  it('refuses a kind that is neither', () => {
    const unknown = { pick: { kind: 'topic', value: 'flexi' }, ...stamp };

    expect(boardArchivedPicksSchema.safeParse([unknown]).success).toBe(false);
  });
});
