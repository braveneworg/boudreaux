/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodePatterns, decodeText, decodeTexts } from './encoded-text';

describe('decodeText', () => {
  it('reads base64 as the UTF-8 text it stands for', () => {
    expect(decodeText('cmVjb3Jk')).toBe('record');
    expect(decodeText('ZG9u4oCZdCDwn6SY')).toBe('don’t 🤘');
  });

  it('fails on text that base64 cannot hold', () => {
    expect(() => decodeText('plain words!')).toThrow();
  });
});

describe('decodeTexts', () => {
  it('reads each entry, in order', () => {
    expect(decodeTexts(['cmVjb3Jk', 'c2hvdw=='])).toEqual(['record', 'show']);
  });
});

describe('decodePatterns', () => {
  // "a <THING> or <THING>", and "a <OTHER>".
  const TWO_THINGS = 'YSA8VEhJTkc+IG9yIDxUSElORz4=';
  const ANOTHER = 'YSA8T1RIRVI+';

  it('puts each named part in its places', () => {
    expect(decodePatterns([TWO_THINGS], { THING: '(?:lp|cd)' })).toEqual([
      'a (?:lp|cd) or (?:lp|cd)',
    ]);
  });

  it('fails on a part it was not given', () => {
    expect(() => decodePatterns([ANOTHER], { THING: 'lp' })).toThrow('OTHER');
  });
});
