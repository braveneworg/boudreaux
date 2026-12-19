/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isHttpsUrl } from './is-https-url';

describe('isHttpsUrl', () => {
  it.each([
    ['a plain address', 'https://example.com'],
    ['an address with a path and a query', 'https://example.com/a/b?c=1#d'],
    ['an address with outer whitespace', '  https://example.com  '],
    ['an address typed in capitals', 'HTTPS://EXAMPLE.COM'],
  ])('accepts %s', (_name, value) => {
    expect(isHttpsUrl(value)).toBe(true);
  });

  it.each([
    ['an http address', 'http://example.com'],
    ['a script address', 'javascript:alert(1)'],
    ['a data address', 'data:text/html,hi'],
    ['a protocol-relative address', '//example.com'],
    ['a path', '/profile'],
    ['a scheme with no host', 'https://'],
    ['a bare host', 'example.com'],
    ['an empty string', ''],
  ])('refuses %s', (_name, value) => {
    expect(isHttpsUrl(value)).toBe(false);
  });
});
