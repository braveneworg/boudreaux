/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';

import ProfilePage from './page';

const authMock = vi.hoisted(() => vi.fn());
const enabledSocialProvidersMock = vi.hoisted(() => vi.fn());

vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirected to ${path}`);
  },
}));
vi.mock('@/lib/config/runtime-config', () => ({
  enabledSocialProviders: enabledSocialProvidersMock,
}));
vi.mock('@/components/forms/profile-form', () => ({
  ProfileForm: ({
    socialProviders,
    savedProfile,
  }: {
    socialProviders: readonly string[];
    savedProfile: { phone: string };
  }) => (
    <div
      data-testid="profile-form"
      data-social-providers={socialProviders.join(',')}
      data-phone={savedProfile.phone}
    />
  ),
}));

describe('profile page', () => {
  beforeEach(() => {
    authMock.mockResolvedValue({ user: { id: 'u1', phone: '555-123-4567' } });
    enabledSocialProvidersMock.mockReturnValue(['google', 'facebook']);
  });

  it('hands the profile form the social providers the server registered', async () => {
    render(await ProfilePage());

    expect(screen.getByTestId('profile-form')).toHaveAttribute(
      'data-social-providers',
      'google,facebook'
    );
  });

  it('hands the profile form the stored profile of the user signed in', async () => {
    render(await ProfilePage());

    expect(screen.getByTestId('profile-form')).toHaveAttribute('data-phone', '555-123-4567');
  });

  it('sends a visitor who is not signed in to the sign-in page', async () => {
    authMock.mockResolvedValueOnce(null);

    await expect(ProfilePage()).rejects.toThrow('redirected to /signin');
  });
});
