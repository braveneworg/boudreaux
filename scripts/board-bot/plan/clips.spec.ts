/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { CLIPS } from './clips';

describe('the clips', () => {
  it('are 33: 23 on a desktop and ten on a phone', () => {
    expect(CLIPS).toHaveLength(33);
    expect(CLIPS.filter(({ screen }) => screen === 'desktop')).toHaveLength(23);
    expect(CLIPS.filter(({ screen }) => screen === 'phone')).toHaveLength(10);
  });

  it('have a file each, named for its screen', () => {
    expect(new Set(CLIPS.map(({ file }) => file)).size).toBe(33);
    expect(CLIPS.filter(({ file, screen }) => !file.startsWith(`${screen}-`))).toEqual([]);
  });

  it('each say something of their own, as the end of a sentence', () => {
    expect(new Set(CLIPS.map(({ about }) => about)).size).toBe(33);
    expect(CLIPS.filter(({ about }) => !/^[a-z].*[^.]$/.test(about))).toEqual([]);
  });
});
