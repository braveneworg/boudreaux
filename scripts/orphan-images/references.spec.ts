/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { extractS3KeyFromUrl, parentPrefix } from './references';

describe('extractS3KeyFromUrl', () => {
  it('answers the decoded path of an address', () => {
    expect(extractS3KeyFromUrl('https://cdn.example.com/media/a%20b/cover.jpg')).toBe(
      'media/a b/cover.jpg'
    );
  });

  it.each([null, undefined, '', 'media/cover.jpg', 'data:image/png;base64,AAAA', 'https://%'])(
    'answers null for %j, which names no object',
    (url) => {
      expect(extractS3KeyFromUrl(url)).toBeNull();
    }
  );
});

describe('parentPrefix', () => {
  it('answers the directory a key is in, with its slash', () => {
    expect(parentPrefix('media/a/cover.jpg')).toBe('media/a/');
  });

  it('answers nothing for a key at the top of the bucket', () => {
    expect(parentPrefix('cover.jpg')).toBe('');
  });
});
