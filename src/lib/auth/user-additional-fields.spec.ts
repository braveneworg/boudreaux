/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readAndClearSignupConsent } from '@/lib/auth/signup-consent';

import { userAdditionalFields } from './user-additional-fields';
import { userCreateBeforeHook } from './user-create-before-hook';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/signup-consent', () => ({ readAndClearSignupConsent: vi.fn() }));
vi.mock('@/lib/services/signup-settings-service', () => ({
  SignupSettingsService: { areSignupsPaused: vi.fn(async () => false) },
}));

const fields = Object.entries(userAdditionalFields);

describe('userAdditionalFields', () => {
  it('names every field the user-create hook sets, which better-auth would drop', async () => {
    vi.mocked(readAndClearSignupConsent).mockResolvedValueOnce({
      termsAcceptedAt: new Date('2026-12-01T10:00:00.000Z'),
      allowSmsNotifications: true,
      allowEmailNotifications: true,
    });

    const created = await userCreateBeforeHook({});

    const set = created === false ? [] : Object.keys(created.data);
    expect(set.length).toBeGreaterThan(0);
    expect(set.filter((name) => !(name in userAdditionalFields))).toEqual([]);
  });

  it('lets no client write one', () => {
    expect(fields.filter(([, { input }]) => input)).toEqual([]);
  });

  it.each(['allowSmsNotifications', 'allowEmailNotifications'] as const)(
    'shows %s on the session, which the profile form saves back',
    (name) => {
      const shown = fields.filter(([, field]) => !('returned' in field)).map(([field]) => field);

      expect(shown).toContain(name);
    }
  );
});
