/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { emailAddress } from './email-address';

describe('emailAddress', () => {
  it('takes a full address, capitals and all', () => {
    expect(emailAddress.parse('Fan@Example.com')).toBe('Fan@Example.com');
  });

  it.each([
    ['no @', 'fan.example.com'],
    ['no domain', 'fan@'],
    ['two @', 'fan@@example.com'],
    ['a space', 'fan club@example.com'],
  ])('refuses an address with %s, in the site’s words', (_name, value) => {
    expect(emailAddress.safeParse(value).error?.issues.map(({ message }) => message)).toEqual([
      'Invalid email address',
    ]);
  });
});
