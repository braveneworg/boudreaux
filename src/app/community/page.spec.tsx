/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import CommunityPage from './page';

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

describe('the page at /community', () => {
  it('shows the submissions for now, until the message board is here', () => {
    expect(() => CommunityPage()).toThrow('REDIRECT:/community/submissions');
  });
});
