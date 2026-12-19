/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { redirect } from 'next/navigation';

import CommunityPage from './page';

vi.mock('next/navigation', () => ({ redirect: vi.fn() }));

describe('the admin Community section', () => {
  it('sends the admin on to the board moderators page', () => {
    CommunityPage();

    expect(vi.mocked(redirect).mock.calls).toEqual([['/admin/community/moderators']]);
  });
});
